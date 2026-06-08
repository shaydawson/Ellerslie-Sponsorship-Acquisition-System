import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// 1x1 transparent GIF
const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (id) {
    try {
      const db = getDb();
      db.prepare("UPDATE outreach_emails SET opened_at = ? WHERE id = ? AND opened_at IS NULL")
        .run(new Date().toISOString(), id);
    } catch {}
  }

  return new NextResponse(PIXEL, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "Pragma": "no-cache",
    },
  });
}
