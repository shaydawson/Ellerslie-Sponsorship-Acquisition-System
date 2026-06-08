import Database from "better-sqlite3";
import path from "path";

const DB_PATH = path.join(process.cwd(), "data.db");

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    initSchema(db);
    migrate(db);
  }
  return db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      client_name TEXT,
      industry TEXT,
      color TEXT DEFAULT '#3b82f6',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS email_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
      label TEXT,
      email TEXT NOT NULL,
      app_password TEXT NOT NULL,
      connected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
      business_name TEXT NOT NULL,
      owner_name TEXT,
      email TEXT,
      phone TEXT,
      website TEXT,
      address TEXT,
      industry TEXT,
      notes TEXT,
      pipeline_stage TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_contacted DATETIME
    );

    CREATE TABLE IF NOT EXISTS outreach_emails (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
      sequence_id INTEGER,
      sequence_step INTEGER,
      email_account_id INTEGER REFERENCES email_accounts(id),
      subject TEXT,
      body TEXT,
      scheduled_for DATETIME,
      sent_at DATETIME,
      opened_at DATETIME,
      replied_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS sms_scripts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
      message TEXT,
      generated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      sent_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS sequences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      steps TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS proposal_packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price_label TEXT NOT NULL,
      timeline TEXT,
      next_steps TEXT NOT NULL DEFAULT '[]',
      contract_text TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS website_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      repo TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function migrate(db: Database.Database) {
  // Add campaign_id to existing tables if upgrading from v1
  const cols = (table: string) =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(r => r.name);

  if (!cols("leads").includes("campaign_id")) {
    db.exec(`ALTER TABLE leads ADD COLUMN campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE`);
  }
  if (!cols("sequences").includes("campaign_id")) {
    db.exec(`ALTER TABLE sequences ADD COLUMN campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE`);
  }
  if (!cols("outreach_emails").includes("email_account_id")) {
    db.exec(`ALTER TABLE outreach_emails ADD COLUMN email_account_id INTEGER REFERENCES email_accounts(id)`);
  }
  if (!cols("outreach_emails").includes("from_name")) {
    db.exec(`ALTER TABLE outreach_emails ADD COLUMN from_name TEXT`);
  }
  if (!cols("leads").includes("facebook")) {
    db.exec(`ALTER TABLE leads ADD COLUMN facebook TEXT`);
  }
  if (!cols("leads").includes("instagram")) {
    db.exec(`ALTER TABLE leads ADD COLUMN instagram TEXT`);
  }
  if (!cols("leads").includes("email2")) {
    db.exec(`ALTER TABLE leads ADD COLUMN email2 TEXT`);
  }
  if (!cols("leads").includes("phone2")) {
    db.exec(`ALTER TABLE leads ADD COLUMN phone2 TEXT`);
  }
  if (!cols("leads").includes("website2")) {
    db.exec(`ALTER TABLE leads ADD COLUMN website2 TEXT`);
  }
  if (!cols("leads").includes("stage_email_sent")) {
    db.exec(`ALTER TABLE leads ADD COLUMN stage_email_sent INTEGER DEFAULT 0`);
  }
  if (!cols("leads").includes("stage_replied")) {
    db.exec(`ALTER TABLE leads ADD COLUMN stage_replied INTEGER DEFAULT 0`);
  }
  if (!cols("leads").includes("stage_won")) {
    db.exec(`ALTER TABLE leads ADD COLUMN stage_won INTEGER DEFAULT 0`);
  }
  if (!cols("leads").includes("stage_lost")) {
    db.exec(`ALTER TABLE leads ADD COLUMN stage_lost INTEGER DEFAULT 0`);
  }
  if (!cols("sequences").includes("banner")) {
    db.exec(`ALTER TABLE sequences ADD COLUMN banner TEXT`);
  }
  if (!cols("email_accounts").includes("color")) {
    db.exec(`ALTER TABLE email_accounts ADD COLUMN color TEXT`);
  }
  if (!cols("outreach_emails").includes("message_id")) {
    db.exec(`ALTER TABLE outreach_emails ADD COLUMN message_id TEXT`);
  }
  if (!cols("leads").includes("revenue")) {
    db.exec(`ALTER TABLE leads ADD COLUMN revenue REAL`);
  }

  // Sync pipeline_stage into boolean flag columns — runs every startup to fix any gaps
  db.exec(`
    UPDATE leads SET stage_email_sent = 1
      WHERE pipeline_stage IN ('email_sent','sms_sent','replied','call_booked','proposal_sent','won','lost')
      AND stage_email_sent = 0;

    UPDATE leads SET stage_replied = 1
      WHERE pipeline_stage IN ('replied','call_booked','proposal_sent','won')
      AND stage_replied = 0;

    UPDATE leads SET stage_won = 1
      WHERE pipeline_stage = 'won' AND stage_won = 0;

    UPDATE leads SET stage_lost = 1
      WHERE pipeline_stage = 'lost' AND stage_lost = 0;
  `);

  // Seed default website template if none exist
  const tplCount = (db.prepare("SELECT COUNT(*) as c FROM website_templates").get() as { c: number }).c;
  if (tplCount === 0) {
    db.prepare("INSERT INTO website_templates (name, description, repo) VALUES (?, ?, ?)").run(
      "TradeWebTemplate", "Trade / local service businesses.", "chookwebdesign/TradeWebTemplate"
    );
  }

  // Migrate legacy single-gmail settings into email_accounts on first campaign
  const legacyEmail = (db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_address") as { value: string } | undefined)?.value;
  const legacyPass = (db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_app_password") as { value: string } | undefined)?.value;
  const legacyName = (db.prepare("SELECT value FROM settings WHERE key = ?").get("your_name") as { value: string } | undefined)?.value;
  const legacyConnectedAt = (db.prepare("SELECT value FROM settings WHERE key = ?").get("gmail_connected_at") as { value: string } | undefined)?.value;

  const campaignCount = (db.prepare("SELECT COUNT(*) as c FROM campaigns").get() as { c: number }).c;

  if (campaignCount === 0) {
    const campaignId = db.prepare("INSERT INTO campaigns (name, client_name) VALUES (?, ?)").run("Default", legacyName ?? "ChookWebDesign").lastInsertRowid;

    if (legacyEmail && legacyPass) {
      db.prepare("INSERT INTO email_accounts (campaign_id, label, email, app_password, connected_at) VALUES (?, ?, ?, ?, ?)").run(
        campaignId, "Primary", legacyEmail, legacyPass, legacyConnectedAt ?? new Date().toISOString()
      );
    }

    // Assign existing leads + sequences to default campaign
    db.prepare("UPDATE leads SET campaign_id = ? WHERE campaign_id IS NULL").run(campaignId);
    db.prepare("UPDATE sequences SET campaign_id = ? WHERE campaign_id IS NULL").run(campaignId);
  }
}
