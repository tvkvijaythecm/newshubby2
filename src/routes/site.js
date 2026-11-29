/** /api/site*, /api/ad-frame/:id and /api/track — CMS content for the public site. */
import { json, HttpError } from '../utils/http.js';
import { checkRateLimit } from '../utils/ratelimit.js';
import { getSettings, getLiveAds, getPageList, getPage, getAdHtml, trackHit } from '../services/cms.js';

const CACHE = { 'Cache-Control': 'public, max-age=60' };
const AD_SLOTS = ['header', 'leader', 'box'];

/** Settings safe to expose publicly (everything in site_settings is public by design). */
async function sitePayload(env) {
  const [settings, ads, pages] = await Promise.all([getSettings(env), getLiveAds(env), getPageList(env)]);
  return {
    success: true,
    updated_at: new Date().toISOString(),
    settings,
    ads: ads.filter((a) => AD_SLOTS.includes(a.slot)),
    pages: pages.map((p) => ({ slug: p.slug, title: p.title })),
  };
}

export async function handleSite(request, env, segments) {
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'Only GET is supported.');
  const [, a, b] = segments;

  if (!a) return json(await sitePayload(env), 200, CACHE);

  if (a === 'pages' && b) {
    const page = await getPage(env, b);
    if (!page) throw new HttpError(404, 'not_found', 'Page not found.');
    return json({ success: true, page }, 200, CACHE);
  }

  if (a === 'manifest.webmanifest') return manifest(env);

  throw new HttpError(404, 'not_found', 'Endpoint not found.');
}

async function manifest(env) {
  const s = await getSettings(env);
  const icon = s.app_icon && typeof s.app_icon === 'object' ? s.app_icon : null;
  const icons = icon && icon.png512
    ? [
      { src: icon.png192 || icon.png512, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: icon.png512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: icon.png512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]
    : [
      { src: '/assets/images/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/assets/images/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/assets/images/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ];
  const body = {
    name: 'NEWSHUB.MY — The Hub of Local News',
    short_name: 'NEWSHUB.MY',
    description: 'Malaysian news, technology, telco and cybersecurity updates from trusted local publishers.',
    id: '/',
    start_url: '/?source=app',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#002B5B',
    lang: 'en-MY',
    categories: ['news'],
    icons,
    shortcuts: [
      { name: 'Latest', url: '/category.html?c=latest' },
      { name: 'Trending', url: '/category.html?c=trending' },
      { name: 'Search', url: '/search.html' },
    ],
  };
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  });
}

/**
 * GET /api/ad-frame/:id — an HTML ad (e.g. an ad network tag) as its own document.
 * The page embeds it in a sandboxed iframe (no same-origin access), so the ad's scripts
 * cannot read the site, cookies or storage. Its own CSP is relaxed so ad networks can load.
 */
export async function handleAdFrame(request, env, segments) {
  const id = segments[1] || '';
  const html = await getAdHtml(env, id);
  if (html === null) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent;display:flex;align-items:center;justify-content:center;min-height:100%}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
  return new Response(doc, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Content-Security-Policy': "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}

function deviceFrom(ua = '') {
  if (/bot|crawl|spider|slurp|preview|headless/i.test(ua)) return 'bot';
  if (/ipad|tablet/i.test(ua)) return 'tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'mobile';
  return 'desktop';
}

function sourceFrom(ref, host) {
  if (!ref) return 'direct';
  try {
    const h = new URL(ref).hostname.replace(/^www\./, '');
    if (host && h === host.replace(/^www\./, '')) return 'internal';
    if (/google\./.test(h)) return 'google';
    if (/facebook\.com|fb\.me|m\.facebook/.test(h)) return 'facebook';
    if (/t\.co$|twitter\.com|x\.com/.test(h)) return 'x';
    if (/whatsapp/.test(h)) return 'whatsapp';
    if (/t\.me|telegram/.test(h)) return 'telegram';
    if (/bing\.com/.test(h)) return 'bing';
    return h.slice(0, 120);
  } catch {
    return 'direct';
  }
}

/** POST /api/track { path, ref, new } — anonymous, aggregated page-view counter. */
export async function handleTrack(request, env, ctx) {
  if (request.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.');
  const rl = await checkRateLimit(env, request, { limit: 60, bucket: 'track' });
  if (!rl.allowed) return new Response(null, { status: 204 });
  let body = {};
  try { body = await request.json(); } catch { /* sendBeacon may send text */ }
  const ua = request.headers.get('user-agent') || '';
  const device = deviceFrom(ua);
  if (device === 'bot') return new Response(null, { status: 204 });
  const url = new URL(request.url);
  const path = String(body.path || '/').replace(/[^\x20-\x7E]/g, '').slice(0, 300);
  const hit = {
    p_path: path.startsWith('/') ? path : '/',
    p_source: sourceFrom(String(body.ref || ''), url.hostname),
    p_device: device,
    p_country: (request.headers.get('x-vercel-ip-country') || request.headers.get('cf-ipcountry') || '??').slice(0, 2).toUpperCase(),
    p_new_visitor: body.new === true,
  };
  const work = trackHit(env, hit).catch((e) => console.error(JSON.stringify({ level: 'warn', msg: 'track_failed', error: String(e && e.message) })));
  if (ctx && ctx.waitUntil) ctx.waitUntil(work); else await work;
  return new Response(null, { status: 204 });
}
