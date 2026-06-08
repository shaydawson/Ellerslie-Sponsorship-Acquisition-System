import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const templates = db.prepare("SELECT * FROM website_templates ORDER BY created_at ASC").all();
  return NextResponse.json(templates);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { name, description, repo, token } = await req.json();
  if (!name || !repo) return NextResponse.json({ error: "Name and repo required" }, { status: 400 });
  const result = db.prepare("INSERT INTO website_templates (name, description, repo) VALUES (?, ?, ?)").run(name, description ?? "", repo);
  const id = result.lastInsertRowid;
  if (token) db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(`github_token_${id}`, token);
  return NextResponse.json({ id });
}

export async function PATCH(req: NextRequest) {
  const db = getDb();
  const { id, name, description, repo, token } = await req.json();
  db.prepare("UPDATE website_templates SET name = ?, description = ?, repo = ? WHERE id = ?").run(name, description ?? "", repo, id);
  if (token) db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(`github_token_${id}`, token);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { id } = await req.json();
  db.prepare("DELETE FROM website_templates WHERE id = ?").run(id);
  db.prepare("DELETE FROM settings WHERE key = ?").run(`github_token_${id}`);
  return NextResponse.json({ ok: true });
}
