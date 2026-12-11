// Tiny portable DB layer: Postgres when DATABASE_URL is set, node:sqlite otherwise.
let pool = null;
let sqlite = null;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    api_key TEXT UNIQUE NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free',
    created_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tracked_emails (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    subject TEXT,
    recipients TEXT,
    html TEXT,
    source TEXT,
    month_key TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    opted_out INTEGER NOT NULL DEFAULT 0,
    opt_token TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS links (
    id TEXT PRIMARY KEY,
    email_id TEXT NOT NULL,
    target TEXT NOT NULL,
    position INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    email_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    ts BIGINT NOT NULL,
    ua TEXT,
    ip_hash TEXT,
    referer TEXT,
    link_id TEXT,
    client TEXT,
    confidence TEXT,
    note TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_email ON events (email_id, ts)`,
  `CREATE INDEX IF NOT EXISTS idx_emails_account ON tracked_emails (account_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_links_email ON links (email_id)`
];

export async function initDb() {
  if (process.env.DATABASE_URL) {
    const pg = (await import('pg')).default;
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false },
      max: 6,
      idleTimeoutMillis: 30000
    });
    await pool.query('SELECT 1');
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    const fs = await import('node:fs');
    const p = process.env.SQLITE_PATH || './data/opentrack.db';
    fs.mkdirSync(p.slice(0, p.lastIndexOf('/')) || '.', { recursive: true });
    sqlite = new DatabaseSync(p);
  }
  for (const stmt of SCHEMA) await exec(stmt);
  // Migration for databases created before the confidence column existed.
  try {
    await exec('ALTER TABLE events ADD COLUMN confidence TEXT');
  } catch {
    /* column already present */
  }
  return pool ? 'postgres' : 'sqlite';
}

function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function norm(params) {
  return (params || []).map((v) => (v === undefined ? null : v));
}

export async function exec(sql) {
  if (pool) return pool.query(sql);
  return sqlite.exec(sql);
}

export async function all(sql, params = []) {
  if (pool) return (await pool.query(toPg(sql), norm(params))).rows;
  return sqlite.prepare(sql).all(...norm(params));
}

export async function get(sql, params = []) {
  const rows = await all(sql, params);
  return rows[0] || null;
}

export async function run(sql, params = []) {
  if (pool) return pool.query(toPg(sql), norm(params));
  return sqlite.prepare(sql).run(...norm(params));
}

export function isPg() {
  return Boolean(pool);
}
