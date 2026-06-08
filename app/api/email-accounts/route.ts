import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  const rows = campaignId
    ? db.prepare("SELECT id, campaign_id, label, email, connected_at, active, color FROM email_accounts WHERE campaign_id = ? ORDER BY id ASC").all(campaignId)
    : db.prepare("SELECT id, campaign_id, label, email, connected_at, active, color FROM email_accounts ORDER BY id ASC").all();
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { campaign_id, label, email, app_password } = await req.json();
  if (!campaign_id || !email || !app_password) {
    return NextResponse.json({ error: "campaign_id, email, and app_password are required" }, { status: 400 });
  }
  const result = db.prepare(
    "INSERT INTO email_accounts (campaign_id, label, email, app_password, connected_at) VALUES (?, ?, ?, ?, ?)"
  ).run(campaign_id, label ?? email, email, app_password, new Date().toISOString());
  return NextResponse.json({ id: result.lastInsertRowid });
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const { id, label, active, app_password, color } = await req.json();
  if (label !== undefined) db.prepare("UPDATE email_accounts SET label = ? WHERE id = ?").run(label, id);
  if (active !== undefined) db.prepare("UPDATE email_accounts SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
  if (app_password !== undefined) db.prepare("UPDATE email_accounts SET app_password = ? WHERE id = ?").run(app_password, id);
  if (color !== undefined) db.prepare("UPDATE email_accounts SET color = ? WHERE id = ?").run(color, id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { id } = await req.json();
  db.prepare("DELETE FROM email_accounts WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
