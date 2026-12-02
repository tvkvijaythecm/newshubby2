/**
 * Read-only access to the NEWSHUB.MY CMS (Supabase) for the public API.
 * Uses the project's publishable key: Row Level Security only exposes published content.
 * Results are cached in memory for a short time so the CMS is not hit on every request,
 * and every call fails soft (returns null/[]) so the news site keeps working if the CMS is down.
 */

// Public values (the publishable key is designed to ship to browsers). Override with env vars.
export const CMS_DEFAULTS = {
  url: 'https://hrvdkqzeynfmkclhhkuh.supabase.co',
  key: 'sb_publishable_0uD0fO_3-5PrrXM-YJ3n1g_1yjjLNOp',
};

const TTL_MS = 60_000;
const memo = new Map();

export function cmsConfig(env = {}) {
  return {
    url: (env.SUPABASE_URL || CMS_DEFAULTS.url).replace(/\/+$/, ''),
    key: env.SUPABASE_KEY || CMS_DEFAULTS.key,
  };
}

function enabled(env) {
  return env.CMS_DISABLED !== '1' && Boolean(cmsConfig(env).url);
}

async function rest(env, path, { fetchImpl = fetch, method = 'GET', body } = {}) {
  const { url, key } = cmsConfig(env);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetchImpl(`${url}/rest/v1/${path}`, {
      method,
      headers: { apikey: key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`CMS HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Cached GET; on failure serves the last good value (or the fallback). */
async function cachedGet(env, path, fallback) {
  if (!enabled(env)) return fallback;
  const hit = memo.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  try {
    const value = await rest(env, path, { fetchImpl: env.CMS_FETCH });
    memo.set(path, { at: Date.now(), value });
    if (memo.size > 200) memo.delete(memo.keys().next().value);
    return value;
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', msg: 'cms_unavailable', path, error: String(err && err.message) }));
    return hit ? hit.value : fallback;
  }
}

export function clearCmsCache() { memo.clear(); }

export async function getSettings(env) {
  const rows = await cachedGet(env, 'site_settings?select=key,value', []);
  return Object.fromEntries((rows || []).map((r) => [r.key, r.value]));
}

export async function getLiveAds(env) {
  return (await cachedGet(env, 'ads?select=id,slot,kind,image_url,mobile_image_url,link_url,alt,updated_at&order=updated_at.desc', [])) || [];
}

export async function getAdHtml(env, id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const rows = await cachedGet(env, `ads?select=id,html,kind&id=eq.${id}`, []);
  const ad = rows && rows[0];
  return ad && ad.kind === 'html' ? ad.html || '' : null;
}

export async function getPageList(env) {
  return (await cachedGet(env, 'site_pages?select=slug,title,sort,updated_at&order=sort', [])) || [];
}

export async function getPage(env, slug) {
  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return null;
  const rows = await cachedGet(env, `site_pages?select=slug,title,body_html,updated_at&slug=eq.${slug}`, []);
  return (rows && rows[0]) || null;
}

const HEADLINE_COLS = 'id,kind,article_id,title,excerpt,image_url,category,source,author,link_url,pinned,position,is_breaking,published_at,updated_at';

export async function getHeadlines(env) {
  return (await cachedGet(env, `headlines?select=${HEADLINE_COLS}&order=pinned.desc,position.asc,published_at.desc&limit=50`, [])) || [];
}

export async function getStory(env, numericId) {
  if (!/^\d{1,12}$/.test(numericId)) return null;
  const rows = await cachedGet(env, `headlines?select=${HEADLINE_COLS},body_html&kind=eq.story&id=eq.${numericId}`, []);
  return (rows && rows[0]) || null;
}

/** A CMS headline in the public article shape used by the API. */
export function headlineToArticle(h, live = null) {
  if (h.kind === 'pick') {
    const base = live || {
      id: h.article_id,
      title: h.title,
      excerpt: h.excerpt,
      image: h.image_url || null,
      source: h.source || 'Publisher',
      source_slug: (h.article_id || '').split('-')[0],
      author: h.author || null,
      category: h.category,
      language: 'en',
      published_at: h.published_at,
      updated_at: h.updated_at,
      original_url: h.link_url || null,
      type: 'aggregated',
      breaking: false,
      tags: [],
    };
    return { ...base, pinned: Boolean(h.pinned), breaking: Boolean(h.is_breaking) || base.breaking };
  }
  return {
    id: `nh-${h.id}`,
    title: h.title,
    excerpt: h.excerpt || '',
    image: h.image_url || null,
    source: h.source || 'NEWSHUB.MY',
    source_slug: 'newshub',
    author: h.author || null,
    category: h.category,
    language: 'en',
    published_at: h.published_at,
    updated_at: h.updated_at,
    original_url: h.link_url || null,
    type: 'original',
    breaking: Boolean(h.is_breaking),
    pinned: Boolean(h.pinned),
    tags: [],
  };
}

/**
 * Save a form submission (contact, correction, report, content removal) to the CMS, where the
 * admin panel's Requests section reads it. Throws when the CMS is unavailable so the caller can
 * tell the visitor to try again instead of losing the request. Returns false when the CMS is disabled.
 */
export async function submitRequest(env, req) {
  if (!enabled(env)) return false;
  await rest(env, 'rpc/submit_request', {
    method: 'POST',
    fetchImpl: env.CMS_FETCH,
    body: { p_type: req.type, p_message: req.message, p_name: req.name, p_email: req.email, p_article_id: req.article_id },
  });
  return true;
}

/** Record one page view in the CMS traffic tables (aggregated, no personal data). */
export async function trackHit(env, hit) {
  if (!enabled(env)) return;
  await rest(env, 'rpc/track_hit', { method: 'POST', body: hit, fetchImpl: env.CMS_FETCH });
}
