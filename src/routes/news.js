/** /api/news* route handlers. */
import { json, HttpError } from '../utils/http.js';
import { parseListQuery } from '../utils/validate.js';
import { checkRateLimit } from '../utils/ratelimit.js';
import { CATEGORY_SLUGS, CATEGORIES } from '../services/categoriser.js';
import {
  listArticles, getArticle, relatedArticles, trendingArticles, breakingArticles,
  recordView, sourceDirectory, lastSync,
} from '../services/repository.js';
import { cacheKeyFromUrl, getCached, getStale, putCached, getCacheVersion } from '../services/cache.js';

const ID_RE = /^[a-z0-9]{2,20}-[0-9]{1,12}$/;

/** Wrap a GET handler with KV caching and stale-cache fallback when D1 fails. */
async function cached(env, url, ttl, producer) {
  const version = await getCacheVersion(env);
  const base = cacheKeyFromUrl(url);
  const key = `v${version}:${base}`;
  const hit = await getCached(env, key);
  if (hit) return json(hit, 200, { 'Cache-Control': 'public, max-age=60', 'X-Cache': 'HIT' });
  try {
    const body = await producer();
    await putCached(env, key, base, body, ttl);
    return json(body, 200, { 'Cache-Control': 'public, max-age=60', 'X-Cache': 'MISS' });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error(JSON.stringify({ level: 'error', msg: 'db_query_failed', path: url.pathname, error: String(err && err.message) }));
    // Database unavailable: serve the last good copy for this exact query if we have one.
    const stale = await getStale(env, base);
    if (stale) return json({ ...stale, stale: true }, 200, { 'Cache-Control': 'no-store', 'X-Cache': 'STALE' });
    throw new HttpError(503, 'service_unavailable', 'News data is temporarily unavailable. Please try again shortly.');
  }
}

function envelope(q, total, articles, extra = {}) {
  return {
    success: true,
    total,
    page: q.page,
    limit: q.limit,
    updated_at: new Date().toISOString(),
    ...extra,
    articles,
  };
}

export async function handleNews(request, env, url, segments) {
  // segments: ['news', ...rest]
  const [, a, b] = segments;
  const method = request.method;

  // POST /api/news/:id/view  — first-party analytics for "Trending"
  if (a && b === 'view') {
    if (method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.');
    if (!ID_RE.test(a)) throw new HttpError(400, 'invalid_parameter', 'Invalid article id.');
    const rl = await checkRateLimit(env, request, { limit: 60, bucket: 'view' });
    if (!rl.allowed) throw new HttpError(429, 'rate_limited', 'Too many requests.');
    const ok = await recordView(env.DB, a);
    if (!ok) throw new HttpError(404, 'not_found', 'Article not found.');
    return json({ success: true }, 202, { 'Cache-Control': 'no-store' });
  }

  if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'Only GET is supported.');
  if (b) throw new HttpError(404, 'not_found', 'Endpoint not found.');

  const p = url.searchParams;

  // GET /api/news
  if (!a) {
    const q = parseListQuery(p);
    return cached(env, url, 120, async () => {
      const { total, articles } = await listArticles(env.DB, q);
      return envelope(q, total, articles);
    });
  }

  // GET /api/news/latest
  if (a === 'latest') {
    const q = parseListQuery(p, { sort: 'desc' });
    return cached(env, url, 60, async () => {
      const [{ total, articles }, breaking] = await Promise.all([
        listArticles(env.DB, q), breakingArticles(env.DB),
      ]);
      return envelope(q, total, articles, { breaking });
    });
  }

  // GET /api/news/trending
  if (a === 'trending') {
    const q = parseListQuery(p, { page: 1 });
    return cached(env, url, 300, async () => {
      const articles = await trendingArticles(env.DB, { limit: q.limit });
      return envelope(q, articles.length, articles, {
        basis: 'page_views',
        window_days: 2,
      });
    });
  }

  // GET /api/news/sources
  if (a === 'sources') {
    return cached(env, url, 120, async () => {
      const [sources, sync] = await Promise.all([sourceDirectory(env.DB), lastSync(env.DB)]);
      return {
        success: true,
        total: sources.length,
        updated_at: new Date().toISOString(),
        last_sync: sync || null,
        categories: CATEGORY_SLUGS.map((slug) => ({ slug, ...CATEGORIES[slug] })),
        sources,
      };
    });
  }

  // GET /api/news/search?q=
  if (a === 'search') {
    if (!p.get('q')) throw new HttpError(400, 'missing_parameter', '"q" is required.');
    const rl = await checkRateLimit(env, request, { limit: 60, bucket: 'search' });
    if (!rl.allowed) throw new HttpError(429, 'rate_limited', 'Too many search requests. Please slow down.');
    const q = parseListQuery(p);
    return cached(env, url, 120, async () => {
      const { total, articles } = await listArticles(env.DB, q);
      return envelope(q, total, articles, { query: q.q });
    });
  }

  // GET /api/news/:category
  if (CATEGORY_SLUGS.includes(a)) {
    const q = parseListQuery(p, { category: a });
    return cached(env, url, 120, async () => {
      const { total, articles } = await listArticles(env.DB, q);
      return envelope(q, total, articles, { category: { slug: a, ...CATEGORIES[a] } });
    });
  }

  // GET /api/news/:id
  if (ID_RE.test(a)) {
    return cached(env, url, 300, async () => {
      const article = await getArticle(env.DB, a);
      if (!article) throw new HttpError(404, 'not_found', 'Article not found.');
      const related = await relatedArticles(env.DB, article, 6);
      return { success: true, updated_at: new Date().toISOString(), article, related };
    });
  }

  throw new HttpError(404, 'not_found', 'Endpoint not found.');
}
