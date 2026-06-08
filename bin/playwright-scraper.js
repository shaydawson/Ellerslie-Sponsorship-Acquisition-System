// Usage: node playwright-scraper.js <industry> <location> <maxResults> <outputFile> <statusFile>
const { chromium } = require("playwright");
const fs = require("fs");

const [, , industry, location, maxResultsStr, outputFile, statusFile] = process.argv;
const MAX = Math.min(parseInt(maxResultsStr) || 60, 120);

function writeStatus(obj) {
  try { fs.writeFileSync(statusFile, JSON.stringify(obj)); } catch {}
}
function writeOutput(arr) {
  try { fs.writeFileSync(outputFile, JSON.stringify(arr)); } catch {}
}

async function scrape() {
  writeStatus({ status: "running", count: 0, total: MAX, pid: process.pid });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    locale: "en-NZ",
  });
  const page = await context.newPage();

  const query = `${industry} ${location}`;
  const url = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  } catch {
    writeStatus({ status: "error", error: "Failed to load Google Maps" });
    await browser.close();
    process.exit(1);
  }

  // Dismiss consent / cookie popup if it appears
  try {
    const consent = page.locator('button:has-text("Accept all"), button:has-text("Reject all"), form[action*="consent"] button').first();
    if (await consent.isVisible({ timeout: 4000 })) await consent.click();
  } catch {}

  // Wait for the results feed
  try {
    await page.waitForSelector('[role="feed"]', { timeout: 20000 });
  } catch {
    writeStatus({ status: "error", error: "No results feed found — Google may have changed layout or rate limited" });
    await browser.close();
    process.exit(1);
  }

  // ── Step 1: Scroll sidebar to collect all result URLs ──────────────────────
  const collected = new Set();
  let noNewCount = 0;

  while (collected.size < MAX && noNewCount < 5) {
    const links = await page.locator('[role="feed"] a[href*="/maps/place/"]').all();

    let addedThisRound = 0;
    for (const link of links) {
      const href = await link.getAttribute("href").catch(() => null);
      if (href && !collected.has(href)) {
        collected.add(href);
        addedThisRound++;
        if (collected.size >= MAX) break;
      }
    }

    if (addedThisRound === 0) {
      noNewCount++;
    } else {
      noNewCount = 0;
    }

    // Check if Google says "end of list"
    const endText = await page.locator('[role="feed"]').textContent({ timeout: 1000 }).catch(() => "");
    if (endText.includes("end of the list") || endText.includes("You've reached")) break;

    // Scroll the sidebar down
    await page.evaluate(() => {
      const feed = document.querySelector('[role="feed"]');
      if (feed) feed.scrollBy(0, 1500);
    });
    await page.waitForTimeout(1200);

    writeStatus({ status: "running", count: 0, total: MAX, phase: "collecting", found: collected.size, pid: process.pid });
  }

  const urls = Array.from(collected).slice(0, MAX);
  writeStatus({ status: "running", count: 0, total: urls.length, phase: "details", pid: process.pid });

  // ── Step 2: Visit each place URL to get full details ──────────────────────
  const results = [];

  for (let i = 0; i < urls.length; i++) {
    const placeUrl = urls[i];

    try {
      await page.goto(placeUrl, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForSelector('h1', { timeout: 10000 });
      await page.waitForTimeout(800);
    } catch {
      continue;
    }

    // Business name
    const name = await page.locator("h1").first().textContent({ timeout: 3000 }).catch(() => "").then(s => s.trim());
    if (!name) continue;

    // Category
    const category = await page.locator('button[jsaction*="category"]').first().textContent({ timeout: 2000 }).catch(() => "").then(s => s.trim());

    // Address — look for the copy-address button tooltip or aria label
    const address = await page.locator('[data-tooltip="Copy address"], [aria-label^="Address"]').first().textContent({ timeout: 2000 }).catch(() => "").then(s => s.trim());

    // Phone
    const phone = await page.locator('[data-tooltip="Copy phone number"], [aria-label^="Phone"]').first().textContent({ timeout: 2000 }).catch(() => "").then(s => s.trim());

    // Website
    const websiteEl = page.locator('a[data-tooltip="Open website"], a[aria-label^="Website"]').first();
    const website = await websiteEl.getAttribute("href", { timeout: 2000 }).catch(() => "").then(s => (s ?? "").trim());

    results.push({
      business_name: name,
      phone: phone.replace(/[^0-9+\-() ]/g, "").trim(),
      website: website.startsWith("http") ? website : "",
      address: address.replace(/[\uE000-\uF8FF]/g, "").trim(),
      industry: category,
      email: "",
    });

    writeStatus({ status: "running", count: results.length, total: urls.length, phase: "details", pid: process.pid });
    writeOutput(results);

    // Small delay to avoid rate limiting
    await page.waitForTimeout(400 + Math.random() * 600);
  }

  await browser.close();

  writeOutput(results);
  writeStatus({ status: "done", count: results.length, total: urls.length, pid: process.pid });
}

scrape().catch(err => {
  writeStatus({ status: "error", error: err.message });
  process.exit(1);
});
