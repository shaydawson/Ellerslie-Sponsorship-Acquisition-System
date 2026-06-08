import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import nodemailer from "nodemailer";
import puppeteer from "puppeteer";
import Stripe from "stripe";

function replaceTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => tokens[key] ?? "");
}

function buildContractHtml(lead: Record<string, string>, pkg: Record<string, string>, yourName: string, tokens: Record<string, string>): string {
  const contractBody = replaceTokens(pkg.contract_text ?? "", tokens);
  const nextSteps: string[] = JSON.parse(pkg.next_steps ?? "[]");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; margin: 0; padding: 48px; color: #1a1a1a; font-size: 13px; line-height: 1.7; }
  .header { text-align: center; border-bottom: 2px solid #1e3a5f; padding-bottom: 24px; margin-bottom: 36px; }
  .logo { font-size: 24px; font-weight: 800; color: #1e3a5f; }
  .subtitle { color: #6b7280; font-size: 12px; margin-top: 4px; }
  .date { display: inline-block; background: #f3f4f6; border-radius: 4px; padding: 2px 10px; font-size: 11px; color: #6b7280; margin-top: 8px; }
  h2 { font-size: 18px; color: #1e3a5f; margin: 28px 0 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }
  p { color: #374151; margin: 8px 0; }
  .parties { background: #f8fafc; border-radius: 8px; padding: 16px 20px; margin: 16px 0; }
  .parties p { margin: 4px 0; }
  .contract-body { white-space: pre-wrap; color: #374151; }
  .next-steps ol { padding-left: 20px; margin: 8px 0; }
  .next-steps li { padding: 3px 0; color: #374151; }
  .payment-clause { background: #fefce8; border: 1px solid #fde047; border-radius: 8px; padding: 16px 20px; margin: 28px 0; }
  .payment-clause p { color: #713f12; font-size: 12px; margin: 0; }
  .signature { margin-top: 48px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
  .sig-block { border-top: 1px solid #1e3a5f; padding-top: 8px; }
  .sig-label { font-size: 11px; color: #6b7280; }
  .footer { text-align: center; color: #9ca3af; font-size: 11px; border-top: 1px solid #e5e7eb; padding-top: 16px; margin-top: 48px; }
</style>
</head>
<body>
  <div class="header">
    <div class="logo">ChookWebDesign</div>
    <div class="subtitle">Service Agreement</div>
    <div class="date">${tokens.date}</div>
  </div>
  <h2>Parties</h2>
  <div class="parties">
    <p><strong>Service Provider:</strong> ChookWebDesign (${yourName})</p>
    <p><strong>Client:</strong> ${lead.business_name}${lead.owner_name ? ` (${lead.owner_name})` : ""}</p>
  </div>
  <h2>Agreement</h2>
  <p class="contract-body">${contractBody}</p>
  ${nextSteps.length > 0 ? `
  <h2>Next Steps</h2>
  <div class="next-steps"><ol>${nextSteps.map((s: string) => `<li>${replaceTokens(s, tokens)}</li>`).join("")}</ol></div>` : ""}
  <h2>Investment</h2>
  <p><strong>Total:</strong> ${pkg.price_label}${pkg.timeline ? ` · Timeline: ${pkg.timeline}` : ""}</p>
  <div class="payment-clause">
    <p><strong>Payment &amp; Agreement:</strong> By making payment through Stripe, the Client acknowledges that they have read, understood, and agree to be bound by the terms of this Agreement.</p>
  </div>
  <div class="signature">
    <div class="sig-block"><p style="height:36px"></p><div class="sig-label">ChookWebDesign — ${yourName}</div></div>
    <div class="sig-block"><p style="height:36px"></p><div class="sig-label">${lead.business_name}${lead.owner_name ? ` — ${lead.owner_name}` : ""}</div></div>
  </div>
  <div class="footer">ChookWebDesign · This agreement is binding upon payment via the enclosed Stripe link.</div>
</body>
</html>`;
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { lead_id, package_id, email_account_id, intro_override } = await req.json();

  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(lead_id) as Record<string, string> | undefined;
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const pkg = db.prepare("SELECT * FROM proposal_packages WHERE id = ?").get(package_id) as Record<string, string> | undefined;
  if (!pkg) return NextResponse.json({ error: "Package not found" }, { status: 404 });

  const account = db.prepare("SELECT * FROM email_accounts WHERE id = ?").get(email_account_id) as Record<string, string> | undefined;
  if (!account) return NextResponse.json({ error: "Email account not found" }, { status: 404 });

  const stripeKey = (db.prepare("SELECT value FROM settings WHERE key = ?").get("stripe_secret_key") as { value: string } | undefined)?.value;
  if (!stripeKey) return NextResponse.json({ error: "Stripe secret key not configured in Settings" }, { status: 400 });

  const campaignId = lead.campaign_id;
  const yourName = (db.prepare("SELECT value FROM settings WHERE key = ?").get(`your_name_${campaignId}`) as { value: string } | undefined)?.value
    ?? (db.prepare("SELECT value FROM settings WHERE key = ?").get("your_name") as { value: string } | undefined)?.value
    ?? "ChookWebDesign";

  const tokens: Record<string, string> = {
    business_name: lead.business_name ?? "",
    owner_name: lead.owner_name ?? "",
    your_name: yourName,
    price: pkg.price_label ?? "",
    timeline: pkg.timeline ?? "",
    date: new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }),
  };

  // Create unique Stripe Payment Link
  let paymentUrl: string;
  try {
    const stripe = new Stripe(stripeKey);
    const price = await stripe.prices.create({
      currency: "aud",
      unit_amount: Math.round(parseFloat(pkg.price_label.replace(/[^0-9.]/g, "")) * 100),
      product_data: { name: `${pkg.name} — ${lead.business_name}` },
    });
    const link = await stripe.paymentLinks.create({
      line_items: [{ price: price.id, quantity: 1 }],
      metadata: { lead_id: String(lead_id), business_name: lead.business_name },
    });
    paymentUrl = link.url;
  } catch (err: unknown) {
    return NextResponse.json({ error: `Stripe error: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }

  // Generate contract PDF
  let pdfBuffer: Buffer;
  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const page = await browser.newPage();
    await page.setContent(buildContractHtml(lead, pkg, yourName, tokens), { waitUntil: "networkidle0" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, margin: { top: "20px", bottom: "20px", left: "20px", right: "20px" } });
    await browser.close();
    pdfBuffer = Buffer.from(pdf);
  } catch (err: unknown) {
    if (browser) await browser.close().catch(() => {});
    return NextResponse.json({ error: `PDF error: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }

  const nextSteps: string[] = JSON.parse(pkg.next_steps ?? "[]");

  // Build email HTML
  const emailHtml = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;font-size:14px;line-height:1.7">
  <div style="border-bottom:2px solid #1e3a5f;padding-bottom:20px;margin-bottom:28px;text-align:center">
    <div style="font-size:22px;font-weight:800;color:#1e3a5f">ChookWebDesign</div>
  </div>

  ${intro_override
    ? intro_override.split("\n").map((line: string) => line.trim() ? `<p>${line}</p>` : "").join("\n  ")
    : `<p>Hi ${lead.owner_name || lead.business_name},</p>
  <p>Fantastic news — we're excited to get started on your project! As discussed, please find your <strong>${pkg.name}</strong> proposal package attached to this email.</p>`
  }

  ${nextSteps.length > 0 ? `
  <h3 style="color:#1e3a5f;margin-top:28px">Next Steps</h3>
  <ol style="padding-left:20px;color:#374151">
    ${nextSteps.map((s: string) => `<li style="padding:3px 0">${replaceTokens(s, tokens)}</li>`).join("")}
  </ol>` : ""}

  <h3 style="color:#1e3a5f;margin-top:28px">Investment</h3>
  <p><strong>${pkg.price_label}</strong>${pkg.timeline ? ` · ${pkg.timeline}` : ""}</p>

  <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:20px;margin:28px 0;text-align:center">
    <p style="margin:0 0 12px;font-weight:600;color:#166534">Ready to get started? Pay your deposit securely via Stripe:</p>
    <a href="${paymentUrl}" style="display:inline-block;background:#1e3a5f;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:700;font-size:15px">Pay Now — ${pkg.price_label}</a>
  </div>

  <div style="background:#fefce8;border:1px solid #fde047;border-radius:8px;padding:16px;margin:20px 0;font-size:12px;color:#713f12">
    <strong>Agreement:</strong> By making payment through Stripe, the Client acknowledges that they have read, understood, and agree to be bound by the terms of this Agreement (attached as PDF).
  </div>

  <p>Please don't hesitate to reach out if you have any questions — I'm happy to jump on a quick call.</p>
  <p style="margin-top:24px">Warm regards,<br><strong>${yourName}</strong><br>ChookWebDesign</p>

  <div style="border-top:1px solid #e5e7eb;margin-top:36px;padding-top:16px;text-align:center;font-size:11px;color:#9ca3af">
    ChookWebDesign · Questions? Just reply to this email
  </div>
</div>`;

  // Send email with PDF attachment
  try {
    const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: account.email, pass: account.app_password } });
    await transport.sendMail({
      from: `${yourName} <${account.email}>`,
      to: lead.email,
      subject: `Your ${pkg.name} Proposal — ${lead.business_name}`,
      html: emailHtml,
      attachments: [{
        filename: `ChookWebDesign_Agreement_${lead.business_name.replace(/\s+/g, "_")}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      }],
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: `Email error: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }

  // Log and update lead stage
  const now = new Date().toISOString();
  db.prepare("UPDATE leads SET pipeline_stage = 'proposal_sent', last_contacted = ? WHERE id = ?").run(now, lead_id);
  db.prepare("INSERT INTO activity_log (lead_id, type, description) VALUES (?, ?, ?)").run(lead_id, "proposal_sent", `Sent ${pkg.name} proposal package via ${account.email}. Stripe: ${paymentUrl}`);

  return NextResponse.json({ ok: true, payment_url: paymentUrl });
}
