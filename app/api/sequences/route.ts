import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  const rows = campaignId
    ? db.prepare("SELECT * FROM sequences WHERE campaign_id = ? ORDER BY id DESC").all(campaignId)
    : db.prepare("SELECT * FROM sequences ORDER BY id DESC").all();
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { campaign_id, name, steps, banner } = await req.json();
  const result = db.prepare("INSERT INTO sequences (campaign_id, name, steps, banner) VALUES (?, ?, ?, ?)").run(campaign_id, name, JSON.stringify(steps), banner ?? null);
  return NextResponse.json({ id: result.lastInsertRowid });
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const { id, name, steps, banner } = await req.json();
  db.prepare("UPDATE sequences SET name = ?, steps = ?, banner = ? WHERE id = ?").run(name, JSON.stringify(steps), banner ?? null, id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { id } = await req.json();
  db.prepare("DELETE FROM sequences WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
