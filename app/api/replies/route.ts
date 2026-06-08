import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");

  const rows = db.prepare(`
    SELECT l.id, l.business_name, l.owner_name, l.email as lead_email, e.replied_at, e.subject,
           ea.label as account_label, ea.email as account_email
    FROM outreach_emails e
    JOIN leads l ON e.lead_id = l.id
    LEFT JOIN email_accounts ea ON ea.id = e.email_account_id
    WHERE e.replied_at IS NOT NULL
      AND e.replied_at >= datetime('now', '-30 days')
      ${campaignId ? "AND l.campaign_id = ?" : ""}
    ORDER BY e.replied_at DESC
    LIMIT 20
  `).all(...(campaignId ? [campaignId] : [])) as {
    id: number;
    business_name: string;
    owner_name: string | null;
    lead_email: string | null;
    replied_at: string;
    subject: string;
    account_label: string | null;
    account_email: string | null;
  }[];

  return NextResponse.json(rows);
}
