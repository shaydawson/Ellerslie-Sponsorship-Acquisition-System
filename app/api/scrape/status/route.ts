import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";

const TMP = path.join(process.cwd(), "tmp");
const STATUS_FILE = path.join(TMP, "status.json");
const OUTPUT_FILE = path.join(TMP, "output.json");

export async function GET() {
  if (!fs.existsSync(STATUS_FILE)) return NextResponse.json({ status: "idle" });

  let statusRaw: Record<string, unknown> = {};
  try { statusRaw = JSON.parse(fs.readFileSync(STATUS_FILE, "utf-8")); } catch {}

  let results: Record<string, unknown>[] = [];
  if (fs.existsSync(OUTPUT_FILE)) {
    try { results = JSON.parse(fs.readFileSync(OUTPUT_FILE, "utf-8")); } catch {}
  }

  if (statusRaw.status === "done" || statusRaw.status === "error") {
    return NextResponse.json({ ...statusRaw, count: results.length, results });
  }

  // Check if the scraper process is still alive
  let running = false;
  if (statusRaw.pid) {
    try { process.kill(statusRaw.pid as number, 0); running = true; } catch { running = false; }
  }

  if (!running && results.length > 0) {
    // Process exited but didn't write done — treat as done
    fs.writeFileSync(STATUS_FILE, JSON.stringify({ ...statusRaw, status: "done" }));
    return NextResponse.json({ status: "done", count: results.length, total: statusRaw.total, results });
  }

  return NextResponse.json({
    status: "running",
    phase: statusRaw.phase ?? "running",
    count: results.length,
    total: statusRaw.total,
  });
}
