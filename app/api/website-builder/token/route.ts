import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const templateId = req.nextUrl.searchParams.get("template_id");
  if (!templateId) return NextResponse.json({ token: null });
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(`github_token_${templateId}`) as { value: string } | undefined;
  return NextResponse.json({ token: row?.value ?? null });
}
