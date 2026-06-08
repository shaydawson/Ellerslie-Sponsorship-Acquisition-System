import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import nodemailer from "nodemailer";
import { renderTemplate, getDailyEmailCap } from "@/lib/templates";
import fs from "fs";
import path from "path";

const PROGRESS_FILE = path.join(process.cwd(), "tmp", "send-progress.json");

function writeProgress(sent: number, total: number, running: boolean) {
  try { fs.writeFileSync(PROGRESS_FILE, JSON.stringify({ sent, total, running })); } catch {}
}

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  // account_ids is a comma-separated list of email_account IDs to use; if omitted, use all active accounts in campaign
  const accountIdsParam = req.nextUrl.searchParams.get("account_ids");

  let accounts: { id: number; email: string; app_password: string; connected_at: string }[];

  if (accountIdsParam) {
    const ids = accountIdsParam.split(",").map(Number).filter(Boolean);
    accounts = ids.map(id => db.prepare("SELECT * FROM email_accounts WHERE id = ?").get(id) as { id: number; email: string; app_password: string; connected_at: string }).filter(Boolean);
  } else if (campaignId) {
    accounts = db.prepare("SELECT * FROM email_accounts WHERE campaign_id = ? AND active = 1").all(campaignId) as typeof accounts;
  } else {
    return NextResponse.json({ error: "campaign_id or account_ids required" }, { status: 400 });
  }

  if (accounts.length === 0) return NextResponse.json({ skipped: "No active email accounts configured" });

  const yourName = (db.prepare("SELECT value FROM settings WHERE key = ?").get("your_name") as { value: string } | undefined)?.value ?? "Shay";
  const trackingBase = (db.prepare("SELECT value FROM settings WHERE key = ?").get("tracking_url") as { value: string } | undefined)?.value?.replace(/\/$/, "") ?? "";
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  // Build capacity info — advisory only, not a hard block
  const capacityMap: Record<number, number> = {};
  let totalRemaining = 0;
  let totalCap = 0;
  for (const acc of accounts) {
    const cap = getDailyEmailCap(acc.connected_at);
    const sent = (db.prepare("SELECT COUNT(*) as c FROM outreach_emails WHERE email_account_id = ? AND sent_at >= ?").get(acc.id, today) as { c: number }).c;
    const remaining = cap - sent;
    capacityMap[acc.id] = remaining;
    totalRemaining += remaining;
    totalCap += cap;
  }
  const overCap = totalRemaining < 0 ? Math.abs(totalRemaining) : 0;

  // Atomically claim all due emails in one synchronous transaction before any async work.
  // This prevents duplicate sends when concurrent requests both see the same unsent rows.
  const claimedAt = now;
  const due = db.transaction(() => {
    const rows = db.prepare(`
      SELECT e.*, l.business_name, l.owner_name, l.email as lead_email, l.website,
             s.banner as sequence_banner
      FROM outreach_emails e
      JOIN leads l ON e.lead_id = l.id
      LEFT JOIN sequences s ON e.sequence_id = s.id
      WHERE e.scheduled_for <= ? AND e.sent_at IS NULL
      ORDER BY e.scheduled_for ASC
    `).all(now) as Record<string, string>[];

    for (const row of rows) {
      db.prepare("UPDATE outreach_emails SET sent_at = ? WHERE id = ? AND sent_at IS NULL").run(claimedAt, row.id);
    }
    return rows;
  })();

  if (due.length === 0) return NextResponse.json({ sent: 0, totalRemaining, overCap });

  // Round-robin across all accounts (no capacity gating)
  let accountIdx = 0;
  const activeAccounts = accounts;

  let sent = 0;
  const results: { email: string; account: string; ok: boolean }[] = [];
  const total = due.filter(e => e.lead_email && activeAccounts.length > 0).length;

  writeProgress(0, total, true);

  for (const email of due) {
    if (!email.lead_email || activeAccounts.length === 0) continue;

    // Simple round-robin across all accounts
    const account = activeAccounts[accountIdx % activeAccounts.length];

    const fromName = (email.from_name as string)?.trim() || yourName;
    const vars = { business_name: email.business_name, owner_name: email.owner_name ?? email.business_name, your_name: yourName, website: email.website };
    const renderedSubject = renderTemplate(email.subject, vars);
    const renderedBody = renderTemplate(email.body, vars);

    const bannerMatch = email.sequence_banner?.match(/^data:([^;]+);base64,(.+)$/);
    const bannerFooter = bannerMatch
      ? `<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;text-align:left"><img src="cid:seq-banner" alt="Banner" style="max-height:48px;max-width:160px;object-fit:contain" /></div>`
      : "";
    const pixel = trackingBase
      ? `<img src="${trackingBase}/api/track/open?id=${email.id}" width="1" height="1" style="display:none;border:0" alt="" />`
      : "";
    const htmlBody = renderedBody.replace(/\n/g, "<br>") + bannerFooter + pixel;
    const attachments = bannerMatch
      ? [{ filename: "banner", cid: "seq-banner", content: Buffer.from(bannerMatch[2], "base64"), contentType: bannerMatch[1] }]
      : [];

    try {
      const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: account.email, pass: account.app_password } });
      const info = await transport.sendMail({ from: `${fromName} <${account.email}>`, to: email.lead_email, subject: renderedSubject, html: htmlBody, text: renderedBody, attachments });

      const sentAt = new Date().toISOString();
      db.prepare("UPDATE outreach_emails SET sent_at = ?, message_id = ?, email_account_id = ?, subject = ?, body = ? WHERE id = ?").run(sentAt, info.messageId ?? null, account.id, renderedSubject, renderedBody, email.id);
      db.prepare("UPDATE leads SET last_contacted = ?, pipeline_stage = CASE WHEN pipeline_stage = 'new' THEN 'email_sent' ELSE pipeline_stage END WHERE id = ?").run(sentAt, email.lead_id);
      db.prepare("INSERT INTO activity_log (lead_id, type, description) VALUES (?, ?, ?)").run(email.lead_id, "email_sent", `Sent via ${account.email}: "${renderedSubject}"`);

      capacityMap[account.id]--;
      sent++;
      results.push({ email: email.lead_email, account: account.email, ok: true });
    } catch {
      // Release the claim so this email can be retried on the next scheduler run
      db.prepare("UPDATE outreach_emails SET sent_at = NULL WHERE id = ?").run(email.id);
      results.push({ email: email.lead_email, account: account.email, ok: false });
    }

    writeProgress(sent, total, true);
    accountIdx++;
  }

  writeProgress(sent, total, false);
  return NextResponse.json({ sent, totalRemaining, overCap, results });
}
