import nodemailer from "nodemailer";
import { getDb } from "./db";

export function getTransport() {
  const db = getDb();
  const gmailRow = db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_address") as { value: string } | undefined;
  const passRow = db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_app_password") as { value: string } | undefined;

  if (!gmailRow?.value || !passRow?.value) {
    throw new Error("Gmail not configured. Go to Settings to connect your Gmail account.");
  }

  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: gmailRow.value,
      pass: passRow.value,
    },
  });
}

export function getGmailAddress(): string | null {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_address") as { value: string } | undefined;
  return row?.value ?? null;
}

export function getTodaySentCount(): number {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const row = db.prepare(
    "SELECT COUNT(*) as count FROM outreach_emails WHERE sent_at >= ? AND sent_at < ?"
  ).get(today, today + "T23:59:59") as { count: number };
  return row.count;
}
