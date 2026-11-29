/**
 * Modular news aggregator.
 * Fetches allow-listed WordPress REST endpoints in parallel, normalises posts,
 * de-duplicates, categorises and stores metadata + short excerpts in D1.
 *
 * Resilience:
 *  - per-request timeout (AbortController)
 *  - retry with exponential backoff + jitter, honours Retry-After
 *  - per-source circuit breaker stored in D1 (source_status)
 *  - Promise.allSettled: one failing publisher never stops the others
 *  - 401/403/451 are treated as "access restricted": never retried or bypassed
 */
import { SOURCES, isPublisherUrl } from './sources.js';
import { categorise } from './categoriser.js';
import { bumpCacheVersion } from './cache.js';
import {
  stripHtml, makeExcerpt, makePreview, detectLanguage, canonicalUrl, titleFingerprint,
  headlineSimilarity, safeHttpsUrl, toIso,
} from '../utils/text.js';

const USER_AGENT = 'NewshubAggregator/1.0 (+https://newshub.my/about.html#sources)';
const PER_PAGE = 20;
const SIMILARITY_THRESHOLD = 0.8;

export class UpstreamError extends Error {
  constructor(message, status, retryable) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch() with timeout + retries + exponential backoff. */
export async function fetchWithRetry(url, {
  timeoutMs = 8000, retries = 3, baseDelayMs = 500, fetchImpl = fetch, headers = {},
} = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...headers },
        signal: ctrl.signal,
        cf: { cacheTtl: 300, cacheEverything: true },
      });
      clearTimeout(timer);
      if (res.ok) return res;
      if ([401, 403, 451].includes(res.status)) {
        throw new UpstreamError(`Access restricted by publisher (HTTP ${res.status})`, res.status, false);
      }
      const retryable = res.status === 429 || res.status >= 500;
      lastErr = new UpstreamError(`Upstream HTTP ${res.status}`, res.status, retryable);
      if (!retryable) throw lastErr;
      const ra = parseInt(res.headers.get('retry-after') || '', 10);
      if (attempt < retries) {
        await sleep(Number.isFinite(ra) ? Math.min(ra * 1000, 10_000) : backoff(attempt, baseDelayMs));
      }
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof UpstreamError && !err.retryable) throw err;
      lastErr = err instanceof UpstreamError ? err
        : new UpstreamError(err.name === 'AbortError' ? `Timed out after ${timeoutMs}ms` : `Network error: ${err.message}`, 0, true);
      if (attempt < retries) await sleep(backoff(attempt, baseDelayMs));
    }
  }
  throw lastErr;
}

function backoff(attempt, base) {
  return base * 2 ** attempt + Math.floor(Math.random() * base);
}

/** Normalise one WordPress post into our article shape. Returns null if unusable. */
export function normalisePost(post, source) {
  if (!post || typeof post !== 'object' || !post.id) return null;
  const link = safeHttpsUrl(post.link);
  if (!link || !isPublisherUrl(source, link)) return null; // must point back to the publisher

  const title = stripHtml(post.title?.rendered || '');
  if (!title) return null;
  let excerpt = makeExcerpt(stripHtml(post.excerpt?.rendered || ''));
  const preview = makePreview(post.content?.rendered || '');
  if (!excerpt && preview.length) excerpt = makeExcerpt(preview.join(' '));
  const emb = post._embedded || {};

  let image = null;
  const media = Array.isArray(emb['wp:featuredmedia']) ? emb['wp:featuredmedia'][0] : null;
  if (media && !media.code) {
    const sizes = media.media_details?.sizes || {};
    image = sizes.large?.source_url || sizes.medium_large?.source_url || media.source_url || null;
  }
  image = image || post.jetpack_featured_media_url || post.yoast_head_json?.og_image?.[0]?.url || null;
  image = image ? safeHttpsUrl(image) : null;

  const author = stripHtml((Array.isArray(emb.author) && emb.author[0]?.name) || post.yoast_head_json?.author || '') || null;

  const terms = Array.isArray(emb['wp:term']) ? emb['wp:term'] : [];
  const flat = terms.flat().filter((t) => t && t.name);
  const categories = flat.filter((t) => t.taxonomy === 'category').map((t) => stripHtml(t.name)).slice(0, 10);
  const tags = flat.filter((t) => t.taxonomy === 'post_tag').map((t) => stripHtml(t.name)).slice(0, 15);

  const language = detectLanguage(`${title} ${excerpt}`, source.defaultLanguage);
  const { category } = categorise({ title, excerpt, categories, tags }, source.defaultCategory);
  const published = toIso(post.date_gmt) || toIso(post.date) || new Date().toISOString();
  const updated = toIso(post.modified_gmt) || toIso(post.modified) || published;

  return {
    id: `${source.slug}-${post.id}`,
    source_post_id: String(post.id),
    title,
    excerpt,
    preview,
    image,
    source: source.name,
    source_slug: source.slug,
    author,
    category,
    categories,
    tags,
    language,
    published_at: published,
    updated_at: updated,
    original_url: link,
    canonical_url: canonicalUrl(link),
    title_fingerprint: titleFingerprint(title),
  };
}

/** Fetch & normalise one source. */
export async function fetchSource(source, opts = {}) {
  const url = new URL(source.endpoint);
  url.searchParams.set('_embed', '1');
  url.searchParams.set('per_page', String(PER_PAGE));
  url.searchParams.set('orderby', 'date');
  url.searchParams.set('order', 'desc');
  const res = await fetchWithRetry(url.toString(), opts);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new UpstreamError('Upstream returned invalid JSON', res.status, true);
  }
  if (!Array.isArray(data)) throw new UpstreamError('Unexpected upstream response shape', res.status, false);
  return data.map((p) => normalisePost(p, source)).filter(Boolean);
}

/** Remove duplicates inside a batch and against recently stored articles. */
export function dedupe(incoming, existing = []) {
  const kept = [];
  const seenUrls = new Set(existing.map((e) => e.canonical_url));
  const seenFp = new Map(existing.map((e) => [e.title_fingerprint, e.id]));
  const pool = existing.map((e) => ({ id: e.id, title: e.title, source_slug: e.source_slug }));
  let removed = 0;

  for (const a of incoming) {
    const existingSame = existing.find((e) => e.id === a.id);
    if (existingSame) { kept.push(a); continue; } // update of the same post
    if (seenUrls.has(a.canonical_url)) { removed++; continue; }
    if (seenFp.has(a.title_fingerprint) && seenFp.get(a.title_fingerprint) !== a.id) { removed++; continue; }
    if (pool.some((p) => p.id !== a.id && headlineSimilarity(p.title, a.title) >= SIMILARITY_THRESHOLD)) { removed++; continue; }
    kept.push(a);
    seenUrls.add(a.canonical_url);
    seenFp.set(a.title_fingerprint, a.id);
    pool.push({ id: a.id, title: a.title, source_slug: a.source_slug });
  }
  return { kept, removed };
}

async function loadStatus(db) {
  const { results } = await db.prepare('SELECT * FROM source_status').all();
  return Object.fromEntries((results || []).map((r) => [r.slug, r]));
}

async function saveStatus(db, slug, patch) {
  await db.prepare(`INSERT INTO source_status (slug, last_attempt_at, last_success_at, last_error, last_http_status,
      consecutive_failures, next_attempt_at, state, last_item_count)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
    ON CONFLICT(slug) DO UPDATE SET
      last_attempt_at = excluded.last_attempt_at,
      last_success_at = COALESCE(excluded.last_success_at, source_status.last_success_at),
      last_error = excluded.last_error,
      last_http_status = excluded.last_http_status,
      consecutive_failures = excluded.consecutive_failures,
      next_attempt_at = excluded.next_attempt_at,
      state = excluded.state,
      last_item_count = COALESCE(excluded.last_item_count, source_status.last_item_count)`)
    .bind(slug, patch.last_attempt_at, patch.last_success_at ?? null, patch.last_error ?? null,
      patch.last_http_status ?? null, patch.consecutive_failures ?? 0, patch.next_attempt_at ?? null,
      patch.state, patch.last_item_count ?? null)
    .run();
}

/** JSON-encode the preview, dropping trailing paragraphs until it fits the column limit. */
function previewJson(paras = []) {
  const p = [...paras];
  let json = JSON.stringify(p);
  while (json.length > 4000 && p.length) { p.pop(); json = JSON.stringify(p); }
  return json;
}

function upsertStatement(db, a, now) {
  return db.prepare(`INSERT INTO articles (id, source_slug, source_post_id, title, excerpt, image, source_name,
      author, category, categories, tags, language, published_at, updated_at, original_url, canonical_url,
      title_fingerprint, fetched_at, preview)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, excerpt = excluded.excerpt, image = excluded.image, author = excluded.author,
      category = CASE WHEN articles.category_locked = 1 THEN articles.category ELSE excluded.category END,
      categories = excluded.categories, tags = excluded.tags, language = excluded.language,
      updated_at = excluded.updated_at, fetched_at = excluded.fetched_at,
      preview = CASE WHEN excluded.preview = '[]' THEN articles.preview ELSE excluded.preview END`)
    .bind(a.id, a.source_slug, a.source_post_id, a.title, a.excerpt, a.image, a.source, a.author, a.category,
      JSON.stringify(a.categories), JSON.stringify(a.tags), a.language, a.published_at, a.updated_at,
      a.original_url, a.canonical_url, a.title_fingerprint, now, previewJson(a.preview));
}

/**
 * Run one synchronisation pass across all sources.
 * @returns summary object (also written to sync_runs)
 */
export async function syncAll(env, { fetchImpl = fetch, force = false, now = new Date() } = {}) {
  const db = env.DB;
  const nowIso = now.toISOString();
  const status = await loadStatus(db);
  const timeoutMs = parseInt(env.UPSTREAM_TIMEOUT_MS || '8000', 10);
  const retries = parseInt(env.UPSTREAM_RETRIES || '3', 10);
  const baseDelayMs = parseInt(env.UPSTREAM_BACKOFF_MS || '500', 10);

  const due = SOURCES.filter((s) => {
    const st = status[s.slug];
    return force || !st || !st.next_attempt_at || st.next_attempt_at <= nowIso;
  });
  const skipped = SOURCES.filter((s) => !due.includes(s)).map((s) => s.slug);

  const results = await Promise.allSettled(
    due.map((s) => fetchSource(s, { fetchImpl, timeoutMs, retries, baseDelayMs })),
  );

  // Recent articles for duplicate detection (last 3 days).
  const since = new Date(now.getTime() - 3 * 86400_000).toISOString();
  const { results: recent } = await db.prepare(
    'SELECT id, title, source_slug, canonical_url, title_fingerprint FROM articles WHERE published_at >= ?1 ORDER BY published_at DESC LIMIT 1000',
  ).bind(since).all();

  const summary = { started_at: nowIso, sources: {}, inserted_or_updated: 0, duplicates_removed: 0, skipped };
  let all = [];

  for (let i = 0; i < due.length; i++) {
    const s = due[i];
    const r = results[i];
    const prev = status[s.slug] || { consecutive_failures: 0 };
    if (r.status === 'fulfilled') {
      all = all.concat(r.value);
      summary.sources[s.slug] = { ok: true, items: r.value.length };
      await saveStatus(db, s.slug, {
        last_attempt_at: nowIso, last_success_at: nowIso, last_error: null, last_http_status: 200,
        consecutive_failures: 0, next_attempt_at: null, state: 'ok', last_item_count: r.value.length,
      });
    } else {
      const err = r.reason || {};
      const failures = (prev.consecutive_failures || 0) + 1;
      const restricted = err.retryable === false && [401, 403, 451].includes(err.status);
      // Back off: 10m, 20m, 40m ... capped at 6h; restricted sources wait 24h and need review.
      const waitMin = restricted ? 1440 : Math.min(10 * 2 ** (failures - 1), 360);
      await saveStatus(db, s.slug, {
        last_attempt_at: nowIso, last_error: String(err.message || err).slice(0, 300),
        last_http_status: err.status || null, consecutive_failures: failures,
        next_attempt_at: new Date(now.getTime() + waitMin * 60_000).toISOString(),
        state: restricted ? 'restricted' : (failures >= 3 ? 'down' : 'degraded'),
      });
      summary.sources[s.slug] = { ok: false, error: String(err.message || err), status: err.status || null };
    }
  }

  // Oldest first, so the publisher that broke a story first is the one kept.
  all.sort((a, b) => a.published_at.localeCompare(b.published_at));
  const { kept, removed } = dedupe(all, recent || []);
  summary.duplicates_removed = removed;

  // D1 batch in chunks.
  for (let i = 0; i < kept.length; i += 50) {
    const chunk = kept.slice(i, i + 50).map((a) => upsertStatement(db, a, nowIso));
    if (chunk.length) await db.batch(chunk);
  }
  summary.inserted_or_updated = kept.length;

  // Retention: keep 120 days of metadata.
  const cutoff = new Date(now.getTime() - 120 * 86400_000).toISOString();
  await db.prepare('DELETE FROM articles WHERE published_at < ?1 AND is_original = 0').bind(cutoff).run();

  summary.finished_at = new Date().toISOString();
  const okCount = Object.values(summary.sources).filter((s) => s.ok).length;
  await db.prepare('INSERT INTO sync_runs (started_at, finished_at, ok_sources, failed_sources, items, duplicates, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(nowIso, summary.finished_at, okCount, due.length - okCount, kept.length, removed, JSON.stringify(summary))
    .run();
  if (okCount > 0) await bumpCacheVersion(env);
  return summary;
}
