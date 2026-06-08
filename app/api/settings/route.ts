import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  const rows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  delete settings.gmail_app_password;
  if (settings.stripe_secret_key) {
    settings.stripe_secret_key_saved = "true";
    delete settings.stripe_secret_key;
  }
  for (const key of Object.keys(settings)) {
    if (key.startsWith("github_token_")) {
      settings[`${key}_saved`] = "true";
      delete settings[key];
    }
  }

  // Resolve per-campaign keys: scoped key takes priority over global fallback
  if (campaignId) {
    const scopedName = db.prepare("SELECT value FROM settings WHERE key = ?").get(`your_name_${campaignId}`) as { value: string } | undefined;
    settings.your_name = scopedName?.value ?? settings.your_name ?? "";
    const scopedLogo = db.prepare("SELECT value FROM settings WHERE key = ?").get(`email_logo_${campaignId}`) as { value: string } | undefined;
    settings.email_logo = scopedLogo?.value ?? settings.email_logo ?? "";
  }

  return NextResponse.json(settings);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const body = await req.json();

  const upsert = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");

  // your_name and email_logo are stored per-campaign when campaign_id is provided
  if (body.your_name !== undefined) {
    const key = body.campaign_id ? `your_name_${body.campaign_id}` : "your_name";
    upsert.run(key, body.your_name);
  }
  if (body.email_logo !== undefined) {
    const key = body.campaign_id ? `email_logo_${body.campaign_id}` : "email_logo";
    upsert.run(key, body.email_logo);
  }

  const allowed = ["gmail_address", "gmail_app_password", "stripe_secret_key"];
  // Save any github_token_* keys
  for (const key of Object.keys(body)) {
    if (key.startsWith("github_token_")) upsert.run(key, body[key]);
  }
  for (const key of allowed) {
    if (body[key] !== undefined) upsert.run(key, body[key]);
  }

  if (body.gmail_address && body.gmail_app_password) {
    const existing = db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_connected_at");
    if (!existing) upsert.run("gmail_connected_at", new Date().toISOString());
  }

  return NextResponse.json({ ok: true });
}
