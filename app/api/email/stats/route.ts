import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  const today = new Date().toISOString().slice(0, 10);

  let sql = `
    SELECT COUNT(*) as c FROM outreach_emails e
    JOIN leads l ON l.id = e.lead_id
    WHERE e.sent_at >= ?
  `;
  const params: unknown[] = [today];
  if (campaignId) { sql += " AND l.campaign_id = ?"; params.push(campaignId); }

  const { c } = db.prepare(sql).get(...params) as { c: number };
  return NextResponse.json({ sent_today: c });
}
