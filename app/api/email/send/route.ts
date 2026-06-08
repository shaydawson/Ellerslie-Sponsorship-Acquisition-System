import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import nodemailer from "nodemailer";
import { renderTemplate } from "@/lib/templates";
import { getDailyEmailCap } from "@/lib/templates";

export async function POST(req: NextRequest) {
  const db = getDb();
  const { lead_id, subject, body, sequence_id, sequence_step, email_account_id } = await req.json();

  const account = db.prepare("SELECT * FROM email_accounts WHERE id = ?").get(email_account_id) as Record<string, string> | undefined;
  if (!account) return NextResponse.json({ error: "Email account not found" }, { status: 400 });

  const cap = getDailyEmailCap(account.connected_at);
  const today = new Date().toISOString().slice(0, 10);
  const todaySent = (db.prepare("SELECT COUNT(*) as c FROM outreach_emails WHERE email_account_id = ? AND sent_at >= ?").get(email_account_id, today) as { c: number }).c;
  // Cap is advisory only — callers can pass force=true to bypass

  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(lead_id) as Record<string, string> | undefined;
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const yourName = (db.prepare("SELECT value FROM settings WHERE key = ?").get("your_name") as { value: string } | undefined)?.value ?? "Shay";
  const vars = { business_name: lead.business_name, owner_name: lead.owner_name ?? lead.business_name, your_name: yourName, website: lead.website };

  const renderedSubject = renderTemplate(subject, vars);
  const renderedBody = renderTemplate(body, vars);

  // Insert record first to get the ID for the tracking pixel
  const insertResult = db.prepare(
    "INSERT INTO outreach_emails (lead_id, sequence_id, sequence_step, email_account_id, subject, body) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(lead_id, sequence_id ?? null, sequence_step ?? null, email_account_id, renderedSubject, renderedBody);
  const emailId = insertResult.lastInsertRowid;

  const baseUrl = req.nextUrl.origin;
  const pixelUrl = `${baseUrl}/api/track/open?id=${emailId}`;
  const seqBannerDataUrl = sequence_id
    ? (db.prepare("SELECT banner FROM sequences WHERE id = ?").get(sequence_id) as { banner: string } | undefined)?.banner
    : undefined;

  const bannerMatch = seqBannerDataUrl?.match(/^data:([^;]+);base64,(.+)$/);
  const bannerFooter = bannerMatch
    ? `<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;text-align:left"><img src="cid:seq-banner" alt="Banner" style="max-height:48px;max-width:160px;object-fit:contain" /></div>`
    : "";
  const htmlBody = renderedBody.replace(/\n/g, "<br>") + bannerFooter +
    `<img src="${pixelUrl}" width="1" height="1" style="display:none;border:0;outline:0" alt="" />`;

  const attachments = bannerMatch
    ? [{ filename: "banner", cid: "seq-banner", content: Buffer.from(bannerMatch[2], "base64"), contentType: bannerMatch[1] }]
    : [];

  try {
    const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: account.email, pass: account.app_password } });
    await transport.sendMail({ from: `${yourName} <${account.email}>`, to: lead.email, subject: renderedSubject, html: htmlBody, text: renderedBody, attachments });
  } catch (err: unknown) {
    db.prepare("DELETE FROM outreach_emails WHERE id = ?").run(emailId);
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE outreach_emails SET sent_at = ? WHERE id = ?").run(now, emailId);
  db.prepare("UPDATE leads SET last_contacted = ?, stage_email_sent = 1, pipeline_stage = CASE WHEN pipeline_stage = 'new' THEN 'email_sent' ELSE pipeline_stage END WHERE id = ?").run(now, lead_id);
  db.prepare("INSERT INTO activity_log (lead_id, type, description) VALUES (?, ?, ?)").run(lead_id, "email_sent", `Sent via ${account.email}: "${renderedSubject}"`);

  return NextResponse.json({ ok: true, sentToday: todaySent + 1, cap });
}
