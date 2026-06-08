import { NextRequest, NextResponse } from "next/server";
import puppeteer from "puppeteer";

export async function POST(req: NextRequest) {
  const { lead, pkg, customNote } = await req.json();

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; margin: 0; padding: 40px; color: #1a1a1a; font-size: 14px; }
  .header { text-align: center; border-bottom: 2px solid #2563eb; padding-bottom: 24px; margin-bottom: 32px; }
  .logo { font-size: 28px; font-weight: 800; color: #2563eb; }
  .subtitle { color: #6b7280; font-size: 13px; margin-top: 4px; }
  .date { display: inline-block; background: #f3f4f6; border-radius: 4px; padding: 2px 10px; font-size: 11px; color: #6b7280; margin-top: 8px; }
  h2 { font-size: 22px; margin-bottom: 4px; }
  h3 { font-size: 16px; margin-bottom: 8px; color: #1e293b; }
  .section { margin-bottom: 28px; }
  .deliverables li { list-style: none; padding: 4px 0; }
  .deliverables li::before { content: "✓ "; color: #16a34a; font-weight: bold; }
  .investment { background: #eff6ff; border-radius: 8px; padding: 20px; }
  .price { font-size: 36px; font-weight: 800; color: #2563eb; }
  .price-note { font-size: 11px; color: #9ca3af; margin-top: 4px; }
  .steps ol { padding-left: 20px; }
  .steps li { padding: 3px 0; color: #374151; }
  .footer { text-align: center; color: #9ca3af; font-size: 11px; border-top: 1px solid #e5e7eb; padding-top: 16px; margin-top: 32px; }
</style>
</head>
<body>
  <div class="header">
    <div class="logo">ChookWebDesign</div>
    <div class="subtitle">Website Proposal</div>
    <div class="date">${new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}</div>
  </div>

  <div class="section">
    <h2>Prepared for: ${lead.business_name}</h2>
    ${lead.owner_name ? `<p style="color:#6b7280">Attn: ${lead.owner_name}</p>` : ""}
  </div>

  <div class="section">
    <h3>We understand your situation</h3>
    <p style="color:#374151;line-height:1.6">In today's digital world, having a strong online presence is essential for ${lead.business_name} to attract and convert new customers. Our goal is to build you a website that does the work for you — bringing in leads while you focus on running your business.</p>
    ${customNote ? `<p style="color:#374151;line-height:1.6;margin-top:10px">${customNote}</p>` : ""}
  </div>

  <div class="section">
    <h3>Our solution — ${pkg.name} Package</h3>
    <ul class="deliverables">
      ${pkg.deliverables.map((d: string) => `<li>${d}</li>`).join("")}
    </ul>
    <p style="color:#6b7280;margin-top:10px">Timeline: ${pkg.timeline}</p>
  </div>

  <div class="section investment">
    <h3>Investment</h3>
    <div class="price">${pkg.price}</div>
    <div class="price-note">50% deposit to begin · 50% on completion</div>
  </div>

  <div class="section steps">
    <h3>Next steps</h3>
    <ol>
      <li>Reply to accept this proposal</li>
      <li>We'll send through a contract and invoice for the deposit</li>
      <li>Kickoff call to discuss your goals and vision</li>
      <li>We get to work!</li>
    </ol>
  </div>

  <div class="footer">ChookWebDesign · Questions? Just reply to this email</div>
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
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="proposal.pdf"` },
    });
  } catch (err: unknown) {
    if (browser) await browser.close().catch(() => {});
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
