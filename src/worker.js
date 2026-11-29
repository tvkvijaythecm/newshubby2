/**
 * NEWSHUB.MY — Cloudflare Worker entry point.
 *  - fetch():     REST API under /api/*, RSS at /rss.xml, everything else -> static assets
 *  - scheduled(): Cron Trigger, synchronises publisher feeds every 10 minutes
 */
import { json, errorResponse, corsHeaders, HttpError } from './utils/http.js';
import { checkRateLimit } from './utils/ratelimit.js';
import { handleNews } from './routes/news.js';
import { handleHealth, handleNewsletter, handleReport, handleAdminSync } from './routes/system.js';
import { handleRss } from './routes/feeds.js';
import { handleSite, handleAdFrame, handleTrack } from './routes/site.js';
import { syncAll } from './services/aggregator.js';

function log(level, msg, fields = {}) {
  console.log(JSON.stringify({ level, msg, time: new Date().toISOString(), ...fields }));
}

async function route(request, env, ctx, url) {
  const segments = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [root] = segments;

  if (root === 'health') return handleHealth(env);
  if (root === 'news') return handleNews(request, env, url, segments);
  if (root === 'newsletter') return handleNewsletter(request, env);
  if (root === 'reports') return handleReport(request, env);
  if (root === 'admin' && segments[1] === 'sync') return handleAdminSync(request, env, ctx);
  if (root === 'site') return handleSite(request, env, segments);
  if (root === 'track') return handleTrack(request, env, ctx);
  if (!root) {
    return json({
      success: true,
      name: 'NEWSHUB.MY API',
      endpoints: [
        'GET /api/news', 'GET /api/news/latest', 'GET /api/news/trending', 'GET /api/news/sources',
        'GET /api/news/search?q=', 'GET /api/news/:category', 'GET /api/news/:id', 'POST /api/news/:id/view',
        'POST /api/newsletter', 'POST /api/reports', 'GET /api/health', 'GET /rss.xml',
        'GET /api/site', 'GET /api/site/pages/:slug', 'GET /api/site/manifest.webmanifest', 'GET /api/ad-frame/:id', 'POST /api/track',
      ],
    });
  }
  throw new HttpError(404, 'not_found', 'Endpoint not found.');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const requestId = request.headers.get('cf-ray') || crypto.randomUUID();
    const started = Date.now();

    if (url.pathname === '/rss.xml') {
      try {
        return await handleRss(env, url);
      } catch (err) {
        log('error', 'rss_failed', { requestId, error: String(err && err.message) });
        return errorResponse(new HttpError(503, 'service_unavailable', 'Feed temporarily unavailable.'), requestId);
      }
    }

    // Sandboxed HTML ad documents: own headers, no API CORS/rate-limit wrapper.
    if (url.pathname.startsWith('/api/ad-frame/')) {
      return handleAdFrame(request, env, url.pathname.replace(/^\/api\//, '').split('/'));
    }

    if (!url.pathname.startsWith('/api')) {
      // Static frontend (Workers Static Assets). Headers come from public/_headers.
      // html_handling is "none" so .html URLs are served as-is; "/" maps to index.html here.
      if (env.ASSETS) {
        if (url.pathname === '/') return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
        return env.ASSETS.fetch(request);
      }
      return new Response('Not found', { status: 404 });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }

    let response;
    try {
      const rl = await checkRateLimit(env, request, { limit: parseInt(env.API_RATE_LIMIT || '120', 10) });
      if (!rl.allowed) {
        throw new HttpError(429, 'rate_limited', 'Too many requests. Please slow down.');
      }
      response = await route(request, env, ctx, url);
    } catch (err) {
      if (!(err instanceof HttpError)) log('error', 'unhandled', { requestId, path: url.pathname, error: String(err && err.stack || err) });
      response = errorResponse(err, requestId);
      if (err instanceof HttpError && err.status === 429) response.headers.set('Retry-After', '60');
    }

    const res = new Response(response.body, response);
    for (const [k, v] of Object.entries(corsHeaders(env))) res.headers.set(k, v);
    res.headers.set('X-Request-Id', requestId);
    log('info', 'request', { requestId, method: request.method, path: url.pathname, status: res.status, ms: Date.now() - started });
    return res;
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      try {
        const summary = await syncAll(env);
        log('info', 'sync_complete', { cron: event.cron, summary });
      } catch (err) {
        log('error', 'sync_failed', { cron: event.cron, error: String(err && err.stack || err) });
      }
    })());
  },
};
