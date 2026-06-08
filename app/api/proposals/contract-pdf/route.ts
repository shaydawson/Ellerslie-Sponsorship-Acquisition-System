import { NextRequest, NextResponse } from "next/server";
import puppeteer from "puppeteer";

function replaceTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => tokens[key] ?? "");
}

export async function POST(req: NextRequest) {
  const { lead, pkg, yourName } = await req.json();

  const tokens: Record<string, string> = {
    business_name: lead.business_name ?? "",
    owner_name: lead.owner_name ?? "",
    your_name: yourName ?? "",
    price: pkg.price_label ?? "",
    timeline: pkg.timeline ?? "",
    date: new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }),
  };

  const contractBody = replaceTokens(pkg.contract_text ?? "", tokens);
  const nextSteps: string[] = JSON.parse(pkg.next_steps ?? "[]");

  const html = `<!DOCTYPE html>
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
  h3 { font-size: 14px; color: #1e293b; margin: 20px 0 6px; }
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
  <div class="next-steps">
    <ol>
      ${nextSteps.map((s: string) => `<li>${replaceTokens(s, tokens)}</li>`).join("")}
    </ol>
  </div>` : ""}

  <h2>Investment</h2>
  <p><strong>Total:</strong> ${pkg.price_label}${pkg.timeline ? ` · Timeline: ${pkg.timeline}` : ""}</p>

  <div class="payment-clause">
    <p><strong>Payment &amp; Agreement:</strong> By making payment through Stripe, the Client acknowledges that they have read, understood, and agree to be bound by the terms of this Agreement.</p>
  </div>

  <div class="signature">
    <div class="sig-block">
      <p style="height:36px"></p>
      <div class="sig-label">ChookWebDesign — ${yourName}</div>
    </div>
    <div class="sig-block">
      <p style="height:36px"></p>
      <div class="sig-label">${lead.business_name}${lead.owner_name ? ` — ${lead.owner_name}` : ""}</div>
    </div>
  </div>

  <div class="footer">ChookWebDesign · This agreement is binding upon payment via the enclosed Stripe link.</div>
</body>
</html>`;

  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, margin: { top: "20px", bottom: "20px", left: "20px", right: "20px" } });
    await browser.close();
    return new NextResponse(Buffer.from(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="contract.pdf"` },
    });
  } catch (err: unknown) {
    if (browser) await browser.close().catch(() => {});
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
