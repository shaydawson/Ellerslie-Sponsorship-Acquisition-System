import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// Returns UTC ISO boundaries for "today" and "yesterday" using a 1 AM NZ reset.
// NZ is UTC+12 (NZST, winter) or UTC+13 (NZDT, summer) — the offset is computed dynamically.
function getNZDayBounds() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Pacific/Auckland",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const parts: Record<string, string> = {};
  fmt.formatToParts(now).forEach(p => { parts[p.type] = p.value; });

  const nzYear = parseInt(parts.year);
  const nzMonth = parseInt(parts.month); // 1-based
  const nzDay = parseInt(parts.day);
  const nzHour = parseInt(parts.hour);
  const nzMinute = parseInt(parts.minute);

  // If before 1 AM NZ, today's reset hasn't happened yet — treat yesterday NZ as the current day start
  let startYear = nzYear, startMonth = nzMonth, startDay = nzDay;
  if (nzHour < 1) {
    const prev = new Date(Date.UTC(nzYear, nzMonth - 1, nzDay - 1));
    startYear = prev.getUTCFullYear();
    startMonth = prev.getUTCMonth() + 1;
    startDay = prev.getUTCDate();
  }

  // Compute NZ offset in whole hours (12 = NZST, 13 = NZDT)
  let offsetHours = (nzHour + nzMinute / 60) - (now.getUTCHours() + now.getUTCMinutes() / 60);
  if (offsetHours < 0) offsetHours += 24;
  offsetHours = Math.round(offsetHours);

  // 1 AM NZ on the start date = midnight UTC on that date + (1 - offset) hours
  const base = Date.UTC(startYear, startMonth - 1, startDay);
  const todayStart = new Date(base + (1 - offsetHours) * 3600000).toISOString();
  const yesterdayStart = new Date(base + (1 - offsetHours) * 3600000 - 86400000).toISOString();
  const tomorrowStart = new Date(base + (1 - offsetHours) * 3600000 + 86400000).toISOString();

  return { todayStart, yesterdayStart, tomorrowStart };
}

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  if (!campaignId) return NextResponse.json({}, { status: 400 });

  const { todayStart, yesterdayStart, tomorrowStart } = getNZDayBounds();

  const count = (sql: string, ...params: unknown[]) =>
    (db.prepare(sql).get(...params) as { c: number }).c;

  const totalLeads = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ?", campaignId);
  const newToday = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND created_at >= ? AND created_at < ?", campaignId, todayStart, tomorrowStart);
  const newYesterday = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND created_at >= ? AND created_at < ?", campaignId, yesterdayStart, todayStart);

  const emailsToday = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON oe.lead_id = l.id WHERE l.campaign_id = ? AND oe.sent_at >= ? AND oe.sent_at < ?",
    campaignId, todayStart, tomorrowStart
  );
  const emailsYesterday = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON oe.lead_id = l.id WHERE l.campaign_id = ? AND oe.sent_at >= ? AND oe.sent_at < ?",
    campaignId, yesterdayStart, todayStart
  );

  const repliedTotal = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND stage_replied = 1", campaignId);
  const repliedToday = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to replied' AND al.created_at >= ? AND al.created_at < ?",
    campaignId, todayStart, tomorrowStart
  );
  const repliedYesterday = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to replied' AND al.created_at >= ? AND al.created_at < ?",
    campaignId, yesterdayStart, todayStart
  );

  const wonTotal = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND stage_won = 1", campaignId);
  const wonToday = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to won' AND al.created_at >= ? AND al.created_at < ?",
    campaignId, todayStart, tomorrowStart
  );
  const wonYesterday = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to won' AND al.created_at >= ? AND al.created_at < ?",
    campaignId, yesterdayStart, todayStart
  );

  const lostTotal = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND stage_lost = 1", campaignId);
  const newLeads = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND pipeline_stage = 'new'", campaignId);
  const emailsSentTotal = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON oe.lead_id = l.id WHERE l.campaign_id = ? AND oe.sent_at IS NOT NULL",
    campaignId
  );

  // Industry breakdown for pie chart (top 8)
  const industryRows = db.prepare(
    "SELECT industry, COUNT(*) as c FROM leads WHERE campaign_id = ? AND industry IS NOT NULL AND industry != '' GROUP BY industry ORDER BY c DESC LIMIT 8"
  ).all(campaignId) as { industry: string; c: number }[];

  // Weekly summary (rolling 7 days) vs previous week (7–14 days ago)
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const twoWeeksAgo = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);

  const weekNewLeads = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND DATE(created_at) >= ?", campaignId, weekAgo);
  const prevWeekNewLeads = count("SELECT COUNT(*) as c FROM leads WHERE campaign_id = ? AND DATE(created_at) >= ? AND DATE(created_at) < ?", campaignId, twoWeeksAgo, weekAgo);

  const weekEmailsSent = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON oe.lead_id = l.id WHERE l.campaign_id = ? AND DATE(oe.sent_at) >= ?",
    campaignId, weekAgo
  );
  const prevWeekEmailsSent = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON oe.lead_id = l.id WHERE l.campaign_id = ? AND DATE(oe.sent_at) >= ? AND DATE(oe.sent_at) < ?",
    campaignId, twoWeeksAgo, weekAgo
  );

  const weekReplies = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to replied' AND DATE(al.created_at) >= ?",
    campaignId, weekAgo
  );
  const prevWeekReplies = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to replied' AND DATE(al.created_at) >= ? AND DATE(al.created_at) < ?",
    campaignId, twoWeeksAgo, weekAgo
  );

  const weekWon = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to won' AND DATE(al.created_at) >= ?",
    campaignId, weekAgo
  );
  const prevWeekWon = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to won' AND DATE(al.created_at) >= ? AND DATE(al.created_at) < ?",
    campaignId, twoWeeksAgo, weekAgo
  );

  const weekLost = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to lost' AND DATE(al.created_at) >= ?",
    campaignId, weekAgo
  );
  const prevWeekLost = count(
    "SELECT COUNT(*) as c FROM activity_log al JOIN leads l ON al.lead_id = l.id WHERE l.campaign_id = ? AND al.type = 'stage_change' AND al.description = 'Moved to lost' AND DATE(al.created_at) >= ? AND DATE(al.created_at) < ?",
    campaignId, twoWeeksAgo, weekAgo
  );

  // Open tracking stats
  const openedTotal = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON l.id = oe.lead_id WHERE l.campaign_id = ? AND oe.opened_at IS NOT NULL",
    campaignId
  );
  const openedThisWeek = count(
    "SELECT COUNT(DISTINCT oe.lead_id) as c FROM outreach_emails oe JOIN leads l ON l.id = oe.lead_id WHERE l.campaign_id = ? AND DATE(oe.opened_at) >= ?",
    campaignId, weekAgo
  );

  // Reply rate per email account
  const accountReplyRows = db.prepare(`
    SELECT ea.id, ea.label, ea.email, ea.connected_at,
      COUNT(DISTINCT CASE WHEN oe.sent_at IS NOT NULL THEN oe.lead_id END) as sent,
      COUNT(DISTINCT CASE WHEN oe.sent_at IS NOT NULL AND l.stage_replied = 1 THEN oe.lead_id END) as replied,
      COUNT(DISTINCT CASE WHEN oe.opened_at IS NOT NULL THEN oe.lead_id END) as opened
    FROM email_accounts ea
    LEFT JOIN outreach_emails oe ON oe.email_account_id = ea.id
    LEFT JOIN leads l ON l.id = oe.lead_id
    WHERE ea.campaign_id = ?
    GROUP BY ea.id
    ORDER BY ea.connected_at ASC
  `).all(campaignId) as { id: number; label: string; email: string; connected_at: string; sent: number; replied: number; opened: number }[];

  // Revenue
  const revenueOverall = (db.prepare(
    "SELECT COALESCE(SUM(revenue), 0) as total FROM leads WHERE campaign_id = ? AND stage_won = 1"
  ).get(campaignId) as { total: number }).total;

  const revenueMonthly = (db.prepare(`
    SELECT COALESCE(SUM(l.revenue), 0) as total
    FROM leads l
    JOIN activity_log al ON al.lead_id = l.id
    WHERE l.campaign_id = ? AND l.stage_won = 1
      AND al.type = 'stage_change' AND al.description = 'Moved to won'
      AND strftime('%Y-%m', al.created_at) = strftime('%Y-%m', 'now')
  `).get(campaignId) as { total: number }).total;

  const wonLeads = db.prepare(`
    SELECT l.id, l.business_name, l.revenue,
      (SELECT al.created_at FROM activity_log al
       WHERE al.lead_id = l.id AND al.type = 'stage_change' AND al.description = 'Moved to won'
       ORDER BY al.created_at DESC LIMIT 1) as won_at
    FROM leads l
    WHERE l.campaign_id = ? AND l.stage_won = 1
    ORDER BY won_at DESC
  `).all(campaignId) as { id: number; business_name: string; revenue: number | null; won_at: string | null }[];

  // Reply rate per industry: replied leads / leads that received at least one email
  const replyRateRows = db.prepare(`
    SELECT l.industry,
      COUNT(DISTINCT CASE WHEN l.stage_replied = 1 THEN l.id END) as replied,
      COUNT(DISTINCT oe.lead_id) as emailed
    FROM leads l
    LEFT JOIN outreach_emails oe ON oe.lead_id = l.id AND oe.sent_at IS NOT NULL
    WHERE l.campaign_id = ? AND l.industry IS NOT NULL AND l.industry != ''
    GROUP BY l.industry
    HAVING emailed > 0
    ORDER BY replied * 1.0 / emailed DESC
  `).all(campaignId) as { industry: string; replied: number; emailed: number }[];

  return NextResponse.json({
    total_leads: totalLeads,
    new_leads: newLeads,
    emails_sent_total: emailsSentTotal,
    revenue_monthly: revenueMonthly,
    revenue_overall: revenueOverall,
    won_leads: wonLeads,
    new_leads_today: newToday,
    new_leads_yesterday: newYesterday,
    emails_today: emailsToday,
    emails_yesterday: emailsYesterday,
    replied_total: repliedTotal,
    replied_today: repliedToday,
    replied_yesterday: repliedYesterday,
    won_total: wonTotal,
    won_today: wonToday,
    won_yesterday: wonYesterday,
    lost_total: lostTotal,
    industry_breakdown: industryRows.map(r => ({ name: r.industry, value: r.c })),
    week_new_leads: weekNewLeads,
    week_emails_sent: weekEmailsSent,
    week_replies: weekReplies,
    week_won: weekWon,
    week_lost: weekLost,
    prev_week_new_leads: prevWeekNewLeads,
    prev_week_emails_sent: prevWeekEmailsSent,
    prev_week_replies: prevWeekReplies,
    prev_week_won: prevWeekWon,
    prev_week_lost: prevWeekLost,
    opened_total: openedTotal,
    opened_this_week: openedThisWeek,
    open_rate: emailsSentTotal > 0 ? Math.round((openedTotal / emailsSentTotal) * 1000) / 10 : null,
    account_reply_rates: accountReplyRows.map(r => ({
      id: r.id,
      label: r.label,
      email: r.email,
      connected_at: r.connected_at,
      sent: r.sent,
      replied: r.replied,
      opened: r.opened,
      open_rate: r.sent > 0 ? Math.round((r.opened / r.sent) * 1000) / 10 : null,
      rate: r.sent > 0 ? Math.round((r.replied / r.sent) * 1000) / 10 : null,
    })),
    reply_rate_by_industry: replyRateRows.map(r => ({
      industry: r.industry,
      replied: r.replied,
      emailed: r.emailed,
      rate: Math.round((r.replied / r.emailed) * 100),
    })),
  });
}
