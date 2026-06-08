import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  const db = getDb();
  const req_body = await req.json();
  const { lead_ids, sequence_id } = req_body;

  const seq = db.prepare("SELECT * FROM sequences WHERE id = ?").get(sequence_id) as { steps: string } | undefined;
  if (!seq) return NextResponse.json({ error: "Sequence not found" }, { status: 404 });

  const steps: { day: number; from_name?: string; subject: string; body: string }[] = JSON.parse(seq.steps);

  const insert = db.prepare(`
    INSERT INTO outreach_emails (lead_id, sequence_id, sequence_step, from_name, subject, body, scheduled_for)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // send_at: base datetime for step 0 (ISO string). Subsequent steps offset by their day count.
  const baseTime = req_body.send_at ? new Date(req_body.send_at) : new Date();

  const assignAll = db.transaction(() => {
    for (const lead_id of lead_ids) {
      for (const step of steps) {
        const scheduled = new Date(baseTime);
        scheduled.setDate(scheduled.getDate() + step.day);
        insert.run(lead_id, sequence_id, step.day, step.from_name ?? null, step.subject, step.body, scheduled.toISOString());
      }
    }
  });

  assignAll();

  return NextResponse.json({ ok: true, queued: lead_ids.length * steps.length });
}
