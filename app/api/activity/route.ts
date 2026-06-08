import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const lead_id = req.nextUrl.searchParams.get("lead_id");
  if (!lead_id) return NextResponse.json({ error: "lead_id required" }, { status: 400 });
  const logs = db.prepare("SELECT * FROM activity_log WHERE lead_id = ? ORDER BY created_at DESC").all(lead_id);
  return NextResponse.json(logs);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { lead_id, type, description } = await req.json();
  db.prepare("INSERT INTO activity_log (lead_id, type, description) VALUES (?, ?, ?)").run(lead_id, type, description);
  return NextResponse.json({ ok: true });
}
