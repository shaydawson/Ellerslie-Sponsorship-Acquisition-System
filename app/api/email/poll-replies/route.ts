import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ImapFlow } from "imapflow";

type EmailAccount = { id: number; email: string; app_password: string; active: number };
type SentEmail = { id: number; lead_id: number; message_id: string };

export async function POST() {
  const db = getDb();

  const accounts = db.prepare("SELECT * FROM email_accounts WHERE active = 1").all() as EmailAccount[];
  const sentEmails = db.prepare(
    "SELECT id, lead_id, message_id FROM outreach_emails WHERE sent_at IS NOT NULL AND replied_at IS NULL AND message_id IS NOT NULL"
  ).all() as SentEmail[];

  if (sentEmails.length === 0) return NextResponse.json({ checked: 0, found: 0 });

  const msgIdMap = new Map<string, SentEmail>();
  for (const e of sentEmails) msgIdMap.set(e.message_id, e);

  let found = 0;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  for (const account of accounts) {
    const client = new ImapFlow({
      host: "imap.gmail.com",
      port: 993,
      secure: true,
      auth: { user: account.email, pass: account.app_password },
      logger: false,
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock("INBOX");
      try {
        const uids = await client.search({ since }, { uid: true });
        if (uids.length === 0) continue;

        for await (const msg of client.fetch(uids.join(","), { headers: ["in-reply-to", "references"], envelope: true }, { uid: true })) {
          const raw = (msg.headers as Buffer | undefined)?.toString() ?? "";

          // Collect all referenced message IDs from In-Reply-To and References headers
          const candidates = new Set<string>();
          const inReplyTo = raw.match(/^in-reply-to:\s*(.+)$/mi)?.[1]?.trim();
          if (inReplyTo) candidates.add(inReplyTo);
          const references = raw.match(/^references:\s*(.+)$/mi)?.[1]?.trim();
          if (references) references.split(/\s+/).filter(Boolean).forEach(r => candidates.add(r));

          for (const id of candidates) {
            const matched = msgIdMap.get(id);
            if (!matched) continue;

            const repliedAt = (msg.envelope as { date?: Date }).date?.toISOString() ?? new Date().toISOString();
            db.prepare("UPDATE outreach_emails SET replied_at = ? WHERE id = ?").run(repliedAt, matched.id);
            db.prepare(
              "UPDATE leads SET pipeline_stage = 'replied', stage_replied = 1 WHERE id = ? AND pipeline_stage NOT IN ('call_booked','proposal_sent','won','lost')"
            ).run(matched.lead_id);
            db.prepare("INSERT INTO activity_log (lead_id, type, description) VALUES (?, ?, ?)").run(
              matched.lead_id, "replied", "Lead replied to email (IMAP)"
            );
            msgIdMap.delete(id);
            found++;
            break;
          }
        }
      } finally {
        lock.release();
      }
    } catch (err) {
      console.error(`IMAP poll error for ${account.email}:`, err);
    } finally {
      try { await client.logout(); } catch {}
    }
  }

  return NextResponse.json({ checked: sentEmails.length, found });
}
