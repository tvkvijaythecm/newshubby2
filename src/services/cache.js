/**
 * KV cache layer.
 *  - fresh:<key>  short TTL, served directly
 *  - stale:<key>  long TTL, served only when D1 is unavailable (cached content fallback)
 * Every KV call is wrapped: a KV outage must never take the API down.
 */
const FRESH_TTL = 120; // seconds (KV minimum is 60)
const STALE_TTL = 60 * 60 * 24 * 3;

export function cacheKeyFromUrl(url) {
  const u = new URL(url);
  const params = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  return `${u.pathname}?${params.map(([k, v]) => `${k}=${v}`).join('&')}`;
}

export async function getCached(env, key) {
  if (!env.CACHE) return null;
  try {
    return await env.CACHE.get(`fresh:${key}`, 'json');
  } catch {
    return null;
  }
}

export async function getStale(env, key) {
  if (!env.CACHE) return null;
  try {
    return await env.CACHE.get(`stale:${key}`, 'json');
  } catch {
    return null;
  }
}

/** freshKey is versioned (invalidated after each sync); staleKey is not (survives as fallback). */
export async function putCached(env, freshKey, staleKey, value, ttl = FRESH_TTL) {
  if (!env.CACHE) return;
  const body = JSON.stringify(value);
  try {
    await Promise.all([
      env.CACHE.put(`fresh:${freshKey}`, body, { expirationTtl: Math.max(60, ttl) }),
      env.CACHE.put(`stale:${staleKey}`, body, { expirationTtl: STALE_TTL }),
    ]);
  } catch {
    /* ignore cache write failures */
  }
}

/** Bump a version so all fresh list caches are bypassed after a sync. */
export async function bumpCacheVersion(env) {
  if (!env.CACHE) return;
  try {
    await env.CACHE.put('meta:cache_version', String(Date.now()));
  } catch {
    /* ignore */
  }
}

export async function getCacheVersion(env) {
  if (!env.CACHE) return '0';
  try {
    return (await env.CACHE.get('meta:cache_version')) || '0';
  } catch {
    return '0';
  }
}
