/* NEWSHUB.MY — applies admin-managed content to every public page:
 * footer text, social links, app icon, advertisement banners, editable pages, and the
 * anonymous visit counter. Fails soft: if the CMS is unreachable the built-in content stays. */
(function () {
  'use strict';
  var NH = window.NH;
  if (!NH || !NH.util) return;
  var U = NH.util;
  var CACHE_KEY = 'nh-site-v1';
  var CACHE_MS = 5 * 60 * 1000;

  function fromSession() {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      return c && Date.now() - c.at < CACHE_MS ? c.data : null;
    } catch (e) { return null; }
  }
  function toSession(data) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* ignore */ }
  }

  function loadSite() {
    if (location.protocol === 'file:') return Promise.resolve(null);
    var cached = fromSession();
    if (cached) return Promise.resolve(cached);
    return fetch('/api/site', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.success) { toSession(d); return d; } return null; })
      .catch(function () { return null; });
  }

  /* ---------------------------------------------------------------- settings */
  function text(v) { return typeof v === 'string' ? v : ''; }

  function applySettings(s) {
    var year = String(new Date().getFullYear());
    U.qsa('[data-cms-text]').forEach(function (el) {
      var v = text(s[el.getAttribute('data-cms-text')]);
      if (v) el.textContent = v.replace(/\{year\}/g, year);
    });
    var email = text(s.contact_email);
    if (email && /^[^\s@<>"']+@[^\s@<>"']+$/.test(email)) {
      U.qsa('[data-cms-email]').forEach(function (a) { a.href = 'mailto:' + email; a.textContent = email; });
    }
    if (s.social && typeof s.social === 'object') {
      Object.keys(s.social).forEach(function (k) {
        if (NH.ICONS && NH.ICONS[k]) NH.config.social[k] = text(s.social[k]);
      });
      if (NH.renderSocial) NH.renderSocial();
    }
    var icon = s.app_icon && typeof s.app_icon === 'object' ? s.app_icon : null;
    if (icon) {
      setLink('icon', icon.png32 || icon.png192, 'image/png');
      setLink('apple-touch-icon', icon.png180 || icon.png192);
    }
  }

  function setLink(rel, href, type) {
    href = U.safeUrl(href);
    if (!href) return;
    U.qsa('link[rel="' + rel + '"]').forEach(function (l) { l.remove(); });
    var l = document.createElement('link');
    l.rel = rel; l.href = href;
    if (type) l.type = type;
    document.head.appendChild(l);
  }

  /* ---------------------------------------------------------------- ads */
  function adHtml(ad) {
    if (ad.kind === 'html') {
      return '<iframe class="ad-frame" src="/api/ad-frame/' + encodeURIComponent(ad.id) + '" title="Advertisement" loading="lazy" scrolling="no" ' +
        'sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
    }
    var img = U.safeUrl(ad.image_url);
    if (!img) return '';
    var mobile = U.safeUrl(ad.mobile_image_url);
    var pic = '<picture>' + (mobile ? '<source media="(max-width: 640px)" srcset="' + U.esc(mobile) + '">' : '') +
      '<img src="' + U.esc(img) + '" alt="' + U.esc(ad.alt || 'Advertisement') + '" loading="lazy" decoding="async"></picture>';
    var link = U.safeUrl(ad.link_url);
    return link ? '<a class="ad-link" href="' + U.esc(link) + '" target="_blank" rel="sponsored noopener">' + pic + '</a>' : pic;
  }

  function applyAds(ads, showPlaceholders) {
    var bySlot = {};
    (ads || []).forEach(function (a) { (bySlot[a.slot] = bySlot[a.slot] || []).push(a); });
    ['header', 'leader', 'box'].forEach(function (slot) {
      U.qsa('.ad-slot--' + slot).forEach(function (el) {
        var list = bySlot[slot] || [];
        if (!list.length) {
          if (showPlaceholders === false) el.classList.add('is-empty-hidden');
          return;
        }
        // Several ads in one slot rotate randomly per page view.
        var ad = list[Math.floor(Math.random() * list.length)];
        var html = adHtml(ad);
        if (!html) return;
        el.innerHTML = '<span class="ad-label">Ad</span>' + html;
        el.classList.add('has-ad');
      });
    });
  }

  /* ---------------------------------------------------------------- pages */
  function applyPage() {
    var el = U.qs('[data-cms-page]');
    if (!el) return;
    var slug = el.getAttribute('data-cms-page') || new URLSearchParams(location.search).get('p') || '';
    if (!/^[a-z0-9-]{1,40}$/.test(slug)) { showMissing(el); return; }
    fetch('/api/site/pages/' + slug, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (r.status === 404) { throw Object.assign(new Error('missing'), { missing: true }); } return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.page) return;
        el.innerHTML = U.sanitizeHtml(d.page.body_html);
        el.removeAttribute('aria-busy');
        U.qsa('[data-cms-title]').forEach(function (t) { t.textContent = d.page.title; });
        if (el.hasAttribute('data-cms-generic')) {
          document.title = d.page.title + ' — NEWSHUB.MY';
          var crumb = U.qs('.breadcrumb [aria-current="page"]');
          if (crumb) crumb.textContent = d.page.title;
        }
        if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
      })
      .catch(function (e) { if (e && e.missing) showMissing(el); else el.removeAttribute('aria-busy'); });
  }

  function showMissing(el) {
    el.removeAttribute('aria-busy');
    if (!el.hasAttribute('data-cms-generic')) return; // static pages keep their built-in text
    el.innerHTML = '<p>This page could not be found.</p><p><a href="/">Back to the homepage</a></p>';
    U.qsa('[data-cms-title]').forEach(function (t) { t.textContent = 'Page not found'; });
  }

  /* ---------------------------------------------------------------- traffic */
  function track() {
    if (location.protocol === 'file:' || navigator.webdriver) return;
    var today = new Date().toISOString().slice(0, 10);
    var isNew = U.store.get('nh-visit-day', '') !== today;
    U.store.set('nh-visit-day', today);
    var params = new URLSearchParams(location.search);
    var keep = ['c', 'id', 'p', 'q'].filter(function (k) { return params.get(k); })
      .map(function (k) { return k + '=' + encodeURIComponent(params.get(k).slice(0, 80)); });
    var path = location.pathname + (keep.length ? '?' + keep.join('&') : '');
    var body = JSON.stringify({ path: path, ref: document.referrer || '', new: isNew });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }))) return;
    } catch (e) { /* fall through */ }
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
  }

  function run() {
    applyPage();
    loadSite().then(function (site) {
      if (!site) return;
      applySettings(site.settings || {});
      applyAds(site.ads, (site.settings || {}).ads_show_placeholders);
    });
    track();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
