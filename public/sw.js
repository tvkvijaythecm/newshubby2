/* NEWSHUB.MY service worker: makes the site installable and keeps recent news readable offline.
 * - Pages and news API: network first, cached copy when offline.
 * - CSS, JS, fonts, icons: served from cache instantly, refreshed in the background.
 * - Never caches the admin panel, tracking or form posts. */
const VERSION = 'nh-v5';
const SHELL = [
  '/', '/index.html', '/category.html', '/article.html', '/search.html', '/page.html', '/404.html',
  '/assets/css/style.css', '/assets/css/responsive.css', '/assets/css/dark-mode.css',
  '/assets/js/theme-init.js', '/assets/js/api.js', '/assets/js/news.js', '/assets/js/search.js',
  '/assets/js/animations.js', '/assets/js/app.js', '/assets/js/cms.js', '/assets/js/shell.js',
  '/assets/images/icon-192.png', '/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const page = await caches.match(new URL(request.url).pathname) || await caches.match('/index.html');
      if (page) return page;
    }
    throw err;
  }
}

// Asset URLs are not fingerprinted, so serve the cached copy instantly and refresh it in the background.
async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  const update = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/track') || url.pathname.startsWith('/api/ad-frame')) return;

  if (url.pathname.startsWith('/api/news') || url.pathname === '/api/site' || url.pathname.startsWith('/api/site/pages')) {
    event.respondWith(networkFirst(req, `${VERSION}-api`));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, `${VERSION}-pages`));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname === '/favicon.svg') {
    event.respondWith(staleWhileRevalidate(event, req));
  }
});
