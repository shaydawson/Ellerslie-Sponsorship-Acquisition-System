import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  const stage = req.nextUrl.searchParams.get("stage");

  let sql = `SELECT l.*,
    CASE WHEN EXISTS(SELECT 1 FROM outreach_emails oe WHERE oe.lead_id = l.id AND oe.opened_at IS NOT NULL) THEN 1 ELSE 0 END as email_opened,
    (SELECT ea.label FROM outreach_emails oe JOIN email_accounts ea ON ea.id = oe.email_account_id WHERE oe.lead_id = l.id AND oe.sent_at IS NOT NULL ORDER BY oe.sent_at DESC LIMIT 1) as sent_by_label,
    (SELECT ea.id FROM outreach_emails oe JOIN email_accounts ea ON ea.id = oe.email_account_id WHERE oe.lead_id = l.id AND oe.sent_at IS NOT NULL ORDER BY oe.sent_at DESC LIMIT 1) as sent_by_id,
    (SELECT ea.color FROM outreach_emails oe JOIN email_accounts ea ON ea.id = oe.email_account_id WHERE oe.lead_id = l.id AND oe.sent_at IS NOT NULL ORDER BY oe.sent_at DESC LIMIT 1) as sent_by_color,
    (SELECT oe.replied_at FROM outreach_emails oe WHERE oe.lead_id = l.id AND oe.replied_at IS NOT NULL ORDER BY oe.replied_at DESC LIMIT 1) as replied_at
    FROM leads l WHERE 1=1`;
  const params: unknown[] = [];
  if (campaignId) { sql += " AND l.campaign_id = ?"; params.push(campaignId); }
  if (stage) { sql += " AND l.pipeline_stage = ?"; params.push(stage); }
  sql += " ORDER BY l.created_at DESC";

  return NextResponse.json(db.prepare(sql).all(...params));
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const body = await req.json();
  const { campaign_id, business_name, owner_name, email, phone, website, facebook, address, industry, notes } = body;

  const existing = db.prepare(
    "SELECT id FROM leads WHERE campaign_id = ? AND ((email = ? AND email != '') OR (phone = ? AND phone != ''))"
  ).get(campaign_id, email ?? "", phone ?? "");

  if (existing) return NextResponse.json({ error: "Duplicate lead" }, { status: 409 });

  const result = db.prepare(`
    INSERT INTO leads (campaign_id, business_name, owner_name, email, phone, website, facebook, address, industry, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(campaign_id, business_name, owner_name ?? null, email ?? null, phone ?? null, website ?? null, facebook ?? null, address ?? null, industry ?? null, notes ?? null);

  return NextResponse.json({ id: result.lastInsertRowid });
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const body = await req.json();
  const { id, ...fields } = body;
  const allowed = ["business_name", "owner_name", "email", "email2", "phone", "phone2", "website", "website2", "facebook", "instagram", "address", "industry", "notes", "pipeline_stage", "last_contacted", "stage_email_sent", "stage_replied", "stage_won", "stage_lost", "revenue"];
  const updates = Object.entries(fields).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return NextResponse.json({ error: "No valid fields" }, { status: 400 });
  db.prepare(`UPDATE leads SET ${updates.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...updates.map(([, v]) => v), id);
  if (fields.pipeline_stage) {
    db.prepare("INSERT INTO activity_log (lead_id, type, description) VALUES (?, ?, ?)").run(id, "stage_change", `Moved to ${fields.pipeline_stage}`);
    // Keep stage flags in sync with pipeline_stage so pipeline dots stay accurate
    const stage = fields.pipeline_stage;
    const es = ["email_sent", "sms_sent", "replied", "call_booked", "proposal_sent", "won", "lost"].includes(stage) ? 1 : 0;
    const re = ["replied", "call_booked", "proposal_sent", "won"].includes(stage) ? 1 : 0;
    const wo = stage === "won" ? 1 : 0;
    const lo = stage === "lost" ? 1 : 0;
    db.prepare("UPDATE leads SET stage_email_sent = ?, stage_replied = ?, stage_won = ?, stage_lost = ? WHERE id = ?").run(es, re, wo, lo, id);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { id } = await req.json();
  db.prepare("DELETE FROM leads WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
