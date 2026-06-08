import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";

const TMP = path.join(process.cwd(), "tmp");
const SCRAPER = path.join(process.cwd(), "bin", "playwright-scraper.js");
const STATUS_FILE = path.join(TMP, "status.json");
const OUTPUT_FILE = path.join(TMP, "output.json");

export async function POST(req: NextRequest) {
  const { location, industry, maxResults } = await req.json();

  if (!location || !industry) {
    return NextResponse.json({ error: "Location and industry are required" }, { status: 400 });
  }

  if (!fs.existsSync(TMP)) fs.mkdirSync(TMP, { recursive: true });
  if (fs.existsSync(OUTPUT_FILE)) fs.unlinkSync(OUTPUT_FILE);

  const max = maxResults ?? 60;
  fs.writeFileSync(STATUS_FILE, JSON.stringify({ status: "running", count: 0, total: max }));

  const proc = spawn("node", [
    SCRAPER,
    industry,
    location,
    String(max),
    OUTPUT_FILE,
    STATUS_FILE,
  ], { detached: true, stdio: "ignore" });

  proc.unref();

  fs.writeFileSync(STATUS_FILE, JSON.stringify({ status: "running", count: 0, total: max, pid: proc.pid }));

  return NextResponse.json({ ok: true, pid: proc.pid });
}
