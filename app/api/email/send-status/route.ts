import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const PROGRESS_FILE = path.join(process.cwd(), "tmp", "send-progress.json");

export async function GET() {
  try {
    const raw = fs.readFileSync(PROGRESS_FILE, "utf8");
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json({ sent: 0, total: 0, running: false });
  }
}

export async function DELETE() {
  try { fs.unlinkSync(PROGRESS_FILE); } catch {}
  return NextResponse.json({ ok: true });
}
