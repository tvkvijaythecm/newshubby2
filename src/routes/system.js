/** Health, forms (newsletter, corrections/reports/contact) and admin sync. */
import { json, HttpError, readJsonBody } from '../utils/http.js';
import { isValidEmail, cleanText, LANGUAGES } from '../utils/validate.js';
import { checkRateLimit } from '../utils/ratelimit.js';
import { sourceDirectory, lastSync } from '../services/repository.js';
import { syncAll } from '../services/aggregator.js';
import { submitRequest } from '../services/cms.js';

export async function handleHealth(env) {
  const checks = { database: 'unknown', cache: env.CACHE ? 'unknown' : 'not_configured' };
  let sources = [];
  let sync = null;
  try {
    await env.DB.prepare('SELECT 1').first();
    checks.database = 'ok';
    [sources, sync] = await Promise.all([sourceDirectory(env.DB), lastSync(env.DB)]);
  } catch {
    checks.database = 'error';
  }
  if (env.CACHE) {
    try {
      await env.CACHE.get('meta:cache_version');
      checks.cache = 'ok';
    } catch {
      checks.cache = 'error';
    }
  }
  const healthy = checks.database === 'ok';
  const okSources = sources.filter((s) => s.status === 'ok').length;
  return json({
    success: healthy,
    status: !healthy ? 'down' : okSources === sources.length ? 'ok' : 'degraded',
    time: new Date().toISOString(),
    checks,
    last_sync: sync,
    sources: sources.map(({ slug, name, status, last_success_at, last_attempt_at, articles }) => ({
      slug, name, status, last_success_at, last_attempt_at, articles,
    })),
  }, healthy ? 200 : 503, { 'Cache-Control': 'no-store' });
}

export async function handleNewsletter(request, env) {
  if (request.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.');
  const rl = await checkRateLimit(env, request, { limit: 5, bucket: 'newsletter' });
  if (!rl.allowed) throw new HttpError(429, 'rate_limited', 'Too many attempts. Please try again later.');
  const body = await readJsonBody(request, 1024);
  if (body.website) return json({ success: true }, 202); // honeypot
  const email = String(body.email || '').trim().toLowerCase();
  if (!isValidEmail(email)) throw new HttpError(422, 'invalid_email', 'Please enter a valid email address.');
  const language = LANGUAGES.includes(body.language) ? body.language : 'en';
  await env.DB.prepare(`INSERT INTO subscribers (email, language, created_at) VALUES (?1, ?2, ?3)
    ON CONFLICT(email) DO UPDATE SET language = excluded.language`).bind(email, language, new Date().toISOString()).run();
  return json({ success: true, message: 'Thanks! Please check your inbox to confirm your subscription.' }, 201, { 'Cache-Control': 'no-store' });
}

const REPORT_TYPES = ['correction', 'report', 'takedown', 'contact'];

export async function handleReport(request, env) {
  if (request.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.');
  const rl = await checkRateLimit(env, request, { limit: 5, bucket: 'report' });
  if (!rl.allowed) throw new HttpError(429, 'rate_limited', 'Too many submissions. Please try again later.');
  const body = await readJsonBody(request, 8192);
  if (body.website) return json({ success: true }, 202); // honeypot
  const type = REPORT_TYPES.includes(body.type) ? body.type : null;
  if (!type) throw new HttpError(422, 'invalid_type', `"type" must be one of: ${REPORT_TYPES.join(', ')}.`);
  const message = cleanText(body.message, 4000);
  if (message.length < 5) throw new HttpError(422, 'invalid_message', 'Please describe the issue (at least 5 characters).');
  const email = body.email ? String(body.email).trim() : null;
  if (email && !isValidEmail(email)) throw new HttpError(422, 'invalid_email', 'Please enter a valid email address.');
  const articleId = body.article_id && /^[a-z0-9-]{3,40}$/.test(body.article_id) ? body.article_id : null;
  const name = cleanText(body.name, 120) || null;
  // The CMS (Supabase) is where admins read requests; on Vercel the local database is temporary.
  try {
    await submitRequest(env, { type, article_id: articleId, name, email, message });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', msg: 'request_not_saved', type, error: String(err && err.message) }));
    throw new HttpError(503, 'service_unavailable', 'We could not send your request just now. Please try again in a few minutes.');
  }
  await env.DB.prepare('INSERT INTO reports (type, article_id, name, email, message, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(type, articleId, name, email, message, new Date().toISOString()).run();
  return json({ success: true, message: 'Thank you. Our editorial team will review your submission.' }, 201, { 'Cache-Control': 'no-store' });
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** POST /api/admin/sync — manual sync, protected by the ADMIN_TOKEN secret (never shipped to the browser). */
export async function handleAdminSync(request, env, ctx) {
  if (request.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.');
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || !timingSafeEqual(token, env.ADMIN_TOKEN)) {
    throw new HttpError(401, 'unauthorized', 'Unauthorized.');
  }
  const summary = await syncAll(env, { force: true });
  return json({ success: true, summary }, 200, { 'Cache-Control': 'no-store' });
}
