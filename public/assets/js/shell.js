/* NEWSHUB.MY — app shell: bottom tab bar on phones, installable PWA (service worker + install prompt). */
(function () {
  'use strict';
  var NH = window.NH;
  if (!NH || !NH.util) return;
  var U = NH.util;

  var TABS = [
    { key: 'home', href: '/', label: 'home', icon: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>' },
    { key: 'latest', href: 'category.html?c=latest', label: 'latest', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
    { key: 'search', href: 'search.html', label: 'searchShort', icon: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>' },
    { key: 'trending', href: 'category.html?c=trending', label: 'trending', icon: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>' },
    { key: 'menu', href: '#', label: 'menu', icon: '<path d="M4 7h16M4 12h16M4 17h16"/>' },
  ];
  var LABELS = { en: { searchShort: 'Search', menu: 'Menu' }, ms: { searchShort: 'Cari', menu: 'Menu' }, zh: { searchShort: '搜索', menu: '菜单' } };
  function label(k) { var l = U.lang(); return (LABELS[l] && LABELS[l][k]) || NH.t(k); }

  function activeKey() {
    var nav = document.body.dataset.nav;
    var page = document.body.dataset.page;
    if (page === 'search') return 'search';
    if (nav === 'latest' || nav === 'trending' || nav === 'home') return nav;
    return '';
  }

  function buildTabbar() {
    if (U.qs('.tabbar') || document.body.dataset.noTabbar !== undefined) return;
    var current = activeKey();
    var nav = document.createElement('nav');
    nav.className = 'tabbar';
    nav.setAttribute('aria-label', 'App');
    nav.innerHTML = TABS.map(function (t) {
      var attrs = t.key === 'menu' ? ' role="button" data-tab-menu' : '';
      return '<a class="tabbar__item" href="' + t.href + '" data-tab="' + t.key + '"' + attrs + (t.key === current ? ' aria-current="page"' : '') + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + t.icon + '</svg><span>' + U.esc(label(t.label)) + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('has-tabbar');
    var menu = U.qs('[data-tab-menu]', nav);
    menu.addEventListener('click', function (e) {
      e.preventDefault();
      var opener = U.qs('[data-open-drawer]');
      if (opener) opener.click();
    });
    document.addEventListener('nh:lang', function () {
      U.qsa('.tabbar__item', nav).forEach(function (a, i) { U.qs('span', a).textContent = label(TABS[i].label); });
    });
  }

  /* ------------------------------------------------------------ PWA */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol !== 'https:' && location.hostname !== 'localhost') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { /* offline support is optional */ });
    });
  }

  var deferredPrompt = null;
  function initInstall() {
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (standalone) { document.documentElement.classList.add('is-standalone'); return; }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      if (U.store.get('nh-install-dismissed', 0) > Date.now() - 14 * 86400000) return;
      showInstallBanner(function () {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.finally(function () { deferredPrompt = null; });
      });
    });
    // iOS Safari has no install prompt: show a one-time hint on phones.
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    if (ios && U.store.get('nh-install-dismissed', 0) < Date.now() - 30 * 86400000 && window.innerWidth < 700) {
      setTimeout(function () { showInstallBanner(null); }, 4000);
    }
  }

  function showInstallBanner(onInstall) {
    if (U.qs('.install-banner')) return;
    var b = document.createElement('div');
    b.className = 'install-banner';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-label', 'Install NEWSHUB.MY');
    var icon = (U.qs('link[rel="apple-touch-icon"]') || {}).href || '/assets/images/icon-192.png';
    b.innerHTML = '<img src="' + U.esc(icon) + '" alt="" width="40" height="40">' +
      '<div class="install-banner__text"><b>Get the NEWSHUB.MY app</b><span>' +
      (onInstall ? 'Full-screen reading, one tap from your home screen.' : 'Tap Share, then “Add to Home Screen”.') + '</span></div>' +
      (onInstall ? '<button type="button" class="btn btn--red btn--sm" data-install>Install</button>' : '') +
      '<button type="button" class="install-banner__close" aria-label="Dismiss" data-dismiss>&times;</button>';
    document.body.appendChild(b);
    requestAnimationFrame(function () { b.classList.add('is-visible'); });
    function close() { b.classList.remove('is-visible'); setTimeout(function () { b.remove(); }, 300); }
    U.qs('[data-dismiss]', b).addEventListener('click', function () { U.store.set('nh-install-dismissed', Date.now()); close(); });
    var btn = U.qs('[data-install]', b);
    if (btn) btn.addEventListener('click', function () { close(); onInstall(); });
  }

  function boot() {
    buildTabbar();
    registerServiceWorker();
    initInstall();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
