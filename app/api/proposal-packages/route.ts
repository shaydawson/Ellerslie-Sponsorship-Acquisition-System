import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  if (!campaignId) return NextResponse.json([]);
  const packages = db.prepare("SELECT * FROM proposal_packages WHERE campaign_id = ? ORDER BY created_at DESC").all(campaignId);
  return NextResponse.json(packages);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { campaign_id, name, price_label, timeline, next_steps, contract_text } = await req.json();
  if (!campaign_id || !name || !price_label) return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  const result = db.prepare(
    "INSERT INTO proposal_packages (campaign_id, name, price_label, timeline, next_steps, contract_text) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(campaign_id, name, price_label, timeline ?? "", JSON.stringify(next_steps ?? []), contract_text ?? "");
  return NextResponse.json({ id: result.lastInsertRowid });
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const { id, name, price_label, timeline, next_steps, contract_text } = await req.json();
  db.prepare(
    "UPDATE proposal_packages SET name = ?, price_label = ?, timeline = ?, next_steps = ?, contract_text = ? WHERE id = ?"
  ).run(name, price_label, timeline ?? "", JSON.stringify(next_steps ?? []), contract_text ?? "", id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { id } = await req.json();
  db.prepare("DELETE FROM proposal_packages WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
