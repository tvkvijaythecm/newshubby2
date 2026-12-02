/**
 * Vercel adapter for the NEWSHUB.MY API.
 *
 * Vercel has no D1, KV or Cron Triggers, so each function instance keeps an in-memory
 * SQLite database (the same stand-in `npm run preview` uses) and synchronises the
 * publisher feeds itself: on the first request, then again when the data is older than
 * SYNC_EVERY_MS. Vercel's CDN caches GET responses, so most visitors never wait for a sync.
 *
 * Limits compared with Cloudflare: page views (Trending) and newsletter sign-ups live only as
 * long as the function instance. Form submissions are also saved to the CMS (admin → Requests). Use the Cloudflare deploy for durable storage.
 *
 * vercel.json rewrites /api/* and /rss.xml here, passing the original path in `__path`.
 */
import worker from '../src/worker.js';
import { syncAll } from '../src/services/aggregator.js';
import { createD1, createKV } from '../scripts/local-env.mjs';

const SYNC_EVERY_MS = 10 * 60 * 1000;

let envPromise = null;
let lastSync = 0;
let syncing = null;

function getEnv() {
  if (!envPromise) {
    envPromise = (async () => ({
      DB: await createD1(':memory:'),
      CACHE: createKV(),
      SITE_URL: process.env.SITE_URL || '',
      CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
      UPSTREAM_TIMEOUT_MS: '7000',
      UPSTREAM_RETRIES: '1',
      UPSTREAM_BACKOFF_MS: '300',
      API_RATE_LIMIT: process.env.API_RATE_LIMIT || '300',
      ADMIN_TOKEN: process.env.ADMIN_TOKEN || '',
    }))().catch((e) => { envPromise = null; throw e; });
  }
  return envPromise;
}

/** Sync once per instance start and whenever the data is stale; concurrent callers share one run. */
async function ensureFresh(env) {
  if (Date.now() - lastSync < SYNC_EVERY_MS) return;
  if (!syncing) {
    syncing = syncAll(env, { force: true })
      .then((s) => {
        const okCount = Object.values(s.sources).filter((x) => x.ok).length;
        if (okCount > 0) lastSync = Date.now();
        console.log(JSON.stringify({ level: 'info', msg: 'vercel_sync', stored: s.inserted_or_updated, sources: s.sources }));
      })
      .catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'vercel_sync_failed', error: String(e && e.message) })))
      .finally(() => { syncing = null; });
  }
  await syncing;
}

async function handle(request) {
  const url = new URL(request.url);
  const original = url.searchParams.get('__path');
  if (original !== null) {
    url.pathname = original === 'rss.xml' ? '/rss.xml' : `/api/${original}`.replace(/\/+$/, '') || '/api';
    url.searchParams.delete('__path');
  }

  const env = await getEnv();
  // CMS-only routes don't need the news database, so they never wait for a feed sync.
  const cmsOnly = /^\/api\/(site|track|ad-frame|reports)(\/|$)/.test(url.pathname);
  if (!cmsOnly) await ensureFresh(env);

  const headers = new Headers(request.headers);
  const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (ip) headers.set('cf-connecting-ip', ip);
  const init = { method: request.method, headers };
  if (!['GET', 'HEAD'].includes(request.method)) init.body = await request.arrayBuffer();

  // Vercel freezes the function after responding, so finish background work first.
  const pending = [];
  const res = await worker.fetch(new Request(url, init), env, { waitUntil: (p) => pending.push(p.catch(() => {})), passThroughOnException() {} });
  if (pending.length) await Promise.all(pending);

  // Let Vercel's CDN serve cacheable GETs, so a cold instance's first sync is rarely on a visitor's path.
  const out = new Response(res.body, res);
  const cc = res.headers.get('cache-control') || '';
  if (request.method === 'GET' && res.status === 200 && /public/.test(cc)) {
    out.headers.set('CDN-Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
  }
  return out;
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const OPTIONS = handle;
