/**
 * Local stand-ins for Cloudflare bindings, used by tests and `npm run preview`.
 *  - D1  -> SQLite. Uses Node's built-in `node:sqlite` (Node >= 22.5) when available,
 *           otherwise the pure-WebAssembly `sql.js` package (works on Node 18+, incl. Windows).
 *  - KV  -> in-memory Map
 * Production uses the real bindings declared in wrangler.toml.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';

// Node 18 has no global Web Crypto; Cloudflare Workers (and Node 20+) do.
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const clean = (args) => args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? Number(a) : a));
const isRead = (sql) => /^\s*(SELECT|WITH|PRAGMA)/i.test(sql);

/* ---------- driver 1: node:sqlite (Node >= 22.5) ---------- */
async function nodeSqliteDriver(file) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  return {
    name: 'node:sqlite',
    exec: (sql) => db.exec(sql),
    all: (sql, args) => db.prepare(sql).all(...args).map((r) => ({ ...r })),
    get: (sql, args) => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    run: (sql, args) => { const i = db.prepare(sql).run(...args); return { changes: Number(i.changes), last_row_id: Number(i.lastInsertRowid) }; },
  };
}

/* ---------- driver 2: sql.js (WebAssembly, any recent Node) ---------- */
async function sqlJsDriver(file) {
  let initSqlJs;
  try {
    initSqlJs = require('sql.js');
  } catch {
    throw new Error('SQLite is not available. Run `npm install` (installs sql.js), or upgrade to Node.js 22 LTS.');
  }
  const SQL = await initSqlJs();
  const persistent = file && file !== ':memory:';
  const db = persistent && existsSync(file) ? new SQL.Database(readFileSync(file)) : new SQL.Database();
  let timer = null;
  let dirty = false;
  const flush = () => {
    clearTimeout(timer);
    if (!persistent || !dirty) return;
    dirty = false;
    try { writeFileSync(file, Buffer.from(db.export())); } catch { /* ignore */ }
  };
  const save = () => {
    if (!persistent) return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(flush, 200);
  };
  if (persistent) {
    // Write pending changes before the process exits (Ctrl+C included).
    process.on('exit', flush);
    for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });
  }
  const rows = (sql, args) => {
    const st = db.prepare(sql);
    try {
      st.bind(args);
      const out = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally {
      st.free();
    }
  };
  return {
    name: 'sql.js',
    exec: (sql) => { db.exec(sql); save(); },
    all: (sql, args) => rows(sql, args),
    get: (sql, args) => rows(sql, args)[0] || null,
    run: (sql, args) => {
      db.run(sql, args);
      const changes = db.getRowsModified();
      const id = db.exec('SELECT last_insert_rowid() AS id')[0]?.values?.[0]?.[0] ?? 0;
      save();
      return { changes, last_row_id: Number(id) };
    },
  };
}

async function openDriver(file) {
  if (!process.env.NH_FORCE_SQLJS) {
    try { return await nodeSqliteDriver(file); } catch { /* fall back */ }
  }
  return sqlJsDriver(file);
}

class Stmt {
  constructor(d, sql, args = []) { this.d = d; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.d, this.sql, clean(args)); }
  async all() {
    if (isRead(this.sql)) return { success: true, results: this.d.all(this.sql, this.args) };
    const m = this.d.run(this.sql, this.args);
    return { success: true, results: [], meta: m };
  }
  async first(col) {
    const r = this.d.get(this.sql, this.args);
    if (!r) return null;
    return col ? r[col] : r;
  }
  async run() { return { success: true, meta: this.d.run(this.sql, this.args) }; }
}

/** Creates a D1-compatible database. */
export async function createD1(file = ':memory:') {
  const d = await openDriver(file);
  d.exec('PRAGMA foreign_keys = ON');
  const dir = join(ROOT, 'migrations');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    try {
      d.exec(readFileSync(join(dir, f), 'utf8'));
    } catch (e) {
      // A persisted local database has already applied ALTER TABLE migrations.
      if (!/duplicate column/i.test(e.message)) throw e;
    }
  }
  return {
    driver: d.name,
    prepare: (sql) => new Stmt(d, sql),
    async batch(stmts) {
      d.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.all());
        d.exec('COMMIT');
        return out;
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql) { d.exec(sql); },
  };
}

export function createKV() {
  const store = new Map();
  return {
    store,
    async get(key, type) {
      const e = store.get(key);
      if (!e || (e.exp && e.exp < Date.now())) return null;
      return type === 'json' ? JSON.parse(e.v) : e.v;
    },
    async put(key, v, opts = {}) {
      store.set(key, { v: String(v), exp: opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : 0 });
    },
    async delete(key) { store.delete(key); },
  };
}

export async function createEnv(overrides = {}) {
  return {
    DB: await createD1(),
    CACHE: createKV(),
    SITE_URL: 'http://localhost:8787',
    UPSTREAM_TIMEOUT_MS: '8000',
    UPSTREAM_RETRIES: '2',
    API_RATE_LIMIT: '1000',
    CMS_DISABLED: '1', // tests never call the real CMS
    ...overrides,
  };
}
