import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";

const TMP         = path.join(process.cwd(), "tmp");
const SCRIPT      = path.join(process.cwd(), "bin", "scrape_emails.py");
const STATUS_FILE = path.join(TMP, "email-status.json");
const OUTPUT_FILE = path.join(TMP, "email-output.json");
const INPUT_FILE  = path.join(TMP, "email-input.json");

export async function POST(req: NextRequest) {
  const { leads } = await req.json();
  if (!leads?.length) return NextResponse.json({ error: "No leads provided" }, { status: 400 });

  if (!fs.existsSync(TMP)) fs.mkdirSync(TMP, { recursive: true });
  if (fs.existsSync(OUTPUT_FILE)) fs.unlinkSync(OUTPUT_FILE);

  fs.writeFileSync(INPUT_FILE, JSON.stringify(leads));
  fs.writeFileSync(STATUS_FILE, JSON.stringify({ done: 0, total: leads.length, complete: false }));

  const proc = spawn("python3", [SCRIPT], { detached: true, stdio: "ignore" });
  proc.unref();

  return NextResponse.json({ ok: true, total: leads.length });
}

export async function GET() {
  if (!fs.existsSync(STATUS_FILE)) return NextResponse.json({ status: "idle" });

  const status = JSON.parse(fs.readFileSync(STATUS_FILE, "utf-8"));

  let results: unknown[] = [];
  if (fs.existsSync(OUTPUT_FILE)) {
    try { results = JSON.parse(fs.readFileSync(OUTPUT_FILE, "utf-8")); } catch { /* still writing */ }
  }

  if (!status.complete) {
    return NextResponse.json({ status: "running", done: status.done ?? 0, total: status.total ?? 0, results });
  }

  return NextResponse.json({ status: "done", done: status.total, total: status.total, results });
}

export async function DELETE() {
  [STATUS_FILE, OUTPUT_FILE, INPUT_FILE].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
  return NextResponse.json({ ok: true });
}
