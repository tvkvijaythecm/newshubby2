/**
 * Local preview server — no Cloudflare account needed.
 *   npm run preview          -> http://localhost:8787
 *
 * Runs the real Worker code with local stand-ins for D1 (SQLite) and KV (memory),
 * serves ./public as static assets, and synchronises the real publisher feeds on start
 * and every 10 minutes (exactly like the production Cron Trigger).
 *
 * Options (env vars): PORT=8787  DB_FILE=.local/newshub.sqlite  NO_SYNC=1
 */
const major = Number(process.versions.node.split('.')[0]);
if (major < 18) {
  console.error(`NEWSHUB.MY preview needs Node.js 18 or newer (you have ${process.version}). Install Node.js 22 LTS from https://nodejs.org`);
  process.exit(1);
}

import http from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.js';
import { syncAll } from '../src/services/aggregator.js';
import { createD1, createKV } from './local-env.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8787);
const DB_FILE = process.env.DB_FILE || join(ROOT, '.local', 'newshub.sqlite');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};

// Security headers mirrored from public/_headers.
const STATIC_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https:; connect-src 'self' https://hrvdkqzeynfmkclhhkuh.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const ASSETS = {
  async fetch(request) {
    const url = new URL(request.url);
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(PUBLIC, path));
    if (!file.startsWith(PUBLIC) || path.includes('/_headers')) return new Response('Forbidden', { status: 403 });
    try {
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not file');
      const body = await readFile(file);
      return new Response(body, { headers: { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', ...STATIC_HEADERS } });
    } catch {
      const body = await readFile(join(PUBLIC, '404.html'));
      return new Response(body, { status: 404, headers: { 'Content-Type': TYPES['.html'], ...STATIC_HEADERS } });
    }
  },
};

await mkdir(dirname(DB_FILE), { recursive: true });
const env = {
  DB: await createD1(DB_FILE),
  CACHE: createKV(),
  ASSETS,
  SITE_URL: `http://localhost:${PORT}`,
  UPSTREAM_TIMEOUT_MS: '8000',
  UPSTREAM_RETRIES: '2',
  API_RATE_LIMIT: '600',
  ADMIN_TOKEN: process.env.ADMIN_TOKEN || '',
};
const ctx = { waitUntil: (p) => p.catch(() => {}), passThroughOnException() {} };

async function runSync() {
  try {
    const s = await syncAll(env, { force: true });
    const line = Object.entries(s.sources).map(([k, v]) => `${k}:${v.ok ? `ok(${v.items})` : `FAILED(${v.error})`}`).join('  ');
    console.log(`[sync] ${new Date().toLocaleTimeString()}  stored=${s.inserted_or_updated} dupes=${s.duplicates_removed}  ${line}`);
  } catch (e) {
    console.error('[sync] failed:', e.message);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(`http://localhost:${PORT}${req.url}`, {
      method: req.method,
      headers: { ...req.headers, 'cf-connecting-ip': req.socket.remoteAddress || '127.0.0.1' },
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    });
    const response = await worker.fetch(request, env, ctx);
    const headers = Object.fromEntries(response.headers.entries());
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
    console.error(e);
  }
});

server.listen(PORT, () => {
  console.log(`NEWSHUB.MY preview running at http://localhost:${PORT}  (database: ${env.DB.driver})`);
  if (!process.env.NO_SYNC) {
    runSync();
    setInterval(runSync, 10 * 60 * 1000);
  }
});
