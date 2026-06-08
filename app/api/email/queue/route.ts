import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  if (!campaignId) return NextResponse.json([]);

  const rows = db.prepare(`
    SELECT
      l.id as lead_id,
      l.business_name,
      l.email,
      s.name as sequence_name,
      COUNT(e.id) as step_count,
      MIN(e.scheduled_for) as next_send_at
    FROM outreach_emails e
    JOIN leads l ON l.id = e.lead_id
    LEFT JOIN sequences s ON s.id = e.sequence_id
    WHERE e.sent_at IS NULL
      AND l.campaign_id = ?
    GROUP BY l.id, e.sequence_id
    ORDER BY MIN(e.scheduled_for) ASC, l.business_name ASC
  `).all(campaignId);

  return NextResponse.json(rows);
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const { lead_ids, scheduled_for } = await req.json();
  const now = scheduled_for ?? new Date().toISOString();
  const update = db.prepare("UPDATE outreach_emails SET scheduled_for = ? WHERE lead_id = ? AND sent_at IS NULL");
  const tx = db.transaction(() => { for (const id of lead_ids) update.run(now, id); });
  tx();
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { lead_id, campaign_id } = await req.json();

  db.prepare(`
    DELETE FROM outreach_emails
    WHERE lead_id = ?
      AND sent_at IS NULL
  `).run(lead_id);

  return NextResponse.json({ ok: true });
}
