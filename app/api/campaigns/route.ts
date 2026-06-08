import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  return NextResponse.json(db.prepare("SELECT * FROM campaigns ORDER BY id ASC").all());
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { name, client_name, industry, color } = await req.json();
  const result = db.prepare(
    "INSERT INTO campaigns (name, client_name, industry, color) VALUES (?, ?, ?, ?)"
  ).run(name, client_name ?? null, industry ?? null, color ?? "#3b82f6");
  return NextResponse.json({ id: result.lastInsertRowid });
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const body = await req.json();
  const { id } = body;
  const allowed = ["name", "client_name", "industry", "color"];
  const updates = Object.entries(body).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return NextResponse.json({ error: "No valid fields" }, { status: 400 });
  db.prepare(`UPDATE campaigns SET ${updates.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`)
    .run(...updates.map(([, v]) => v), id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { id } = await req.json();
  const count = (db.prepare("SELECT COUNT(*) as c FROM campaigns").get() as { c: number }).c;
  if (count <= 1) return NextResponse.json({ error: "Cannot delete last campaign" }, { status: 400 });
  db.prepare("DELETE FROM campaigns WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
