/**
 * API rate limiting.
 * Uses the Workers Rate Limiting binding (env.API_RATE_LIMITER) when configured,
 * otherwise falls back to a best-effort per-isolate fixed window.
 */
const windows = new Map();
const WINDOW_MS = 60_000;

export async function checkRateLimit(env, request, { limit = 120, bucket = 'api' } = {}) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon';
  const key = `${bucket}:${ip}`;

  if (env.API_RATE_LIMITER && typeof env.API_RATE_LIMITER.limit === 'function') {
    try {
      const { success } = await env.API_RATE_LIMITER.limit({ key });
      return { allowed: success, remaining: success ? undefined : 0 };
    } catch {
      /* fall through to in-memory limiter */
    }
  }

  const now = Date.now();
  let w = windows.get(key);
  if (!w || now - w.start > WINDOW_MS) {
    w = { start: now, count: 0 };
    windows.set(key, w);
    if (windows.size > 5000) windows.clear(); // bound memory
  }
  w.count++;
  return { allowed: w.count <= limit, remaining: Math.max(0, limit - w.count), reset: Math.ceil((w.start + WINDOW_MS - now) / 1000) };
}
