import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  const db = getDb();
  const { rows, campaign_id } = await req.json() as { rows: Record<string, string>[]; campaign_id: number };

  let imported = 0;
  let skipped = 0;

  const insert = db.prepare(`
    INSERT INTO leads (campaign_id, business_name, owner_name, email, phone, website, address, industry, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const checkDup = db.prepare(
    "SELECT id FROM leads WHERE campaign_id = ? AND ((email = ? AND email != '') OR (phone = ? AND phone != ''))"
  );

  const importMany = db.transaction((rows: Record<string, string>[]) => {
    for (const row of rows) {
      const email = row.email?.trim() ?? "";
      const phone = row.phone?.trim() ?? "";
      if (checkDup.get(campaign_id, email, phone)) { skipped++; continue; }
      insert.run(campaign_id, row.business_name?.trim() || "Unknown", row.owner_name?.trim() || null, email || null, phone || null, row.website?.trim() || null, row.address?.trim() || null, row.industry?.trim() || null, row.notes?.trim() || null);
      imported++;
    }
  });

  importMany(rows);
  return NextResponse.json({ imported, skipped });
}
