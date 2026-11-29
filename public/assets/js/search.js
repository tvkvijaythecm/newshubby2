/* NEWSHUB.MY — full-screen search overlay with autocomplete, recent searches and filters; search results page. */
(function () {
  'use strict';
  var NH = window.NH;
  var U = NH.util;
  var esc = U.esc;
  var RECENT_KEY = 'nh-recent-searches';
  var ICON_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  var ICON_CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

  function recent() { return U.store.get(RECENT_KEY, []); }
  function remember(q) {
    q = String(q || '').trim();
    if (q.length < 2) return;
    var list = recent().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    list.unshift(q);
    U.store.set(RECENT_KEY, list.slice(0, 8));
  }

  function optionsHtml() {
    return {
      category: '<option value="">All categories</option>' + NH.CATEGORIES.map(function (c) { return '<option value="' + c.slug + '">' + esc(c.en) + '</option>'; }).join(''),
      source: '<option value="">All sources</option>' + NH.SOURCES.map(function (s) { return '<option value="' + s.slug + '">' + esc(s.name) + '</option>'; }).join(''),
      language: '<option value="">All languages</option><option value="en">English</option><option value="ms">Bahasa Melayu</option><option value="zh">中文</option>',
    };
  }

  function buildOverlay() {
    var o = optionsHtml();
    var el = document.createElement('div');
    el.className = 'search-overlay';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Search NEWSHUB.MY');
    el.innerHTML =
      '<div class="search-panel">' +
        '<form class="search-panel__top" role="search" action="search.html">' + ICON_SEARCH +
          '<label class="sr-only" for="nh-search-input">Search news</label>' +
          '<input id="nh-search-input" class="search-panel__input" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="' + esc(NH.t('searchPlaceholder')) + '" ' +
            'role="combobox" aria-expanded="false" aria-controls="nh-search-results" aria-autocomplete="list">' +
          '<span class="kbd" aria-hidden="true">Esc</span>' +
          '<button type="button" class="icon-btn" data-close-search aria-label="Close search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>' +
        '</form>' +
        '<div class="search-panel__filters">' +
          '<label class="sr-only" for="sf-cat">Category</label><select id="sf-cat" class="select" data-sf="category">' + o.category + '</select>' +
          '<label class="sr-only" for="sf-src">Source</label><select id="sf-src" class="select" data-sf="source">' + o.source + '</select>' +
          '<label class="sr-only" for="sf-lang">Language</label><select id="sf-lang" class="select" data-sf="language">' + o.language + '</select>' +
        '</div>' +
        '<div class="search-panel__body" id="nh-search-results" aria-live="polite"></div>' +
      '</div>';
    document.body.appendChild(el);
    return el;
  }

  var overlay, input, body, lastFocus, activeIdx = -1, reqSeq = 0;

  function filters() {
    var f = {};
    U.qsa('[data-sf]', overlay).forEach(function (s) { if (s.value) f[s.dataset.sf] = s.value; });
    return f;
  }

  function renderRecent() {
    var list = recent();
    if (!list.length) {
      body.innerHTML = '<div class="search-empty">' + ICON_SEARCH + '<strong>Search Malaysian news</strong>Try “5G”, “scam”, “iPhone” or “Maxis”.</div>';
      return;
    }
    body.innerHTML = '<div class="search-group"><span>Recent searches</span><button type="button" data-clear-recent>Clear</button></div><div class="suggest">' +
      list.map(function (q) { return '<button type="button" class="recent" data-recent="' + esc(q) + '">' + ICON_CLOCK + '<span>' + esc(q) + '</span></button>'; }).join('') + '</div>';
  }

  var suggest = U.debounce(function () {
    var q = input.value.trim();
    if (q.length < 2) { renderRecent(); input.setAttribute('aria-expanded', 'false'); return; }
    var seq = ++reqSeq;
    body.innerHTML = '<div class="suggest">' + new Array(4).join('<div style="display:grid;grid-template-columns:54px 1fr;gap:12px;padding:10px 12px"><div class="skeleton" style="height:42px"></div><div><div class="skeleton sk-line sk-line--w80"></div><div class="skeleton sk-line sk-line--w60"></div></div></div>') + '</div>';
    NH.api.get('/news/search', Object.assign({ q: q, limit: 6 }, filters())).then(function (r) {
      if (seq !== reqSeq) return; // a newer request superseded this one
      activeIdx = -1;
      if (!r.articles.length) {
        body.innerHTML = '<div class="search-empty">' + ICON_SEARCH + '<strong>No results for “' + esc(q) + '”</strong>Try different keywords or remove a filter.</div>';
        input.setAttribute('aria-expanded', 'false');
        return;
      }
      body.innerHTML = '<div class="search-group"><span>' + r.total + ' result' + (r.total === 1 ? '' : 's') + '</span><a href="search.html?' + new URLSearchParams(Object.assign({ q: q }, filters())) + '" style="color:var(--blue);font-size:12px;text-transform:none;letter-spacing:0">See all →</a></div>' +
        '<div class="suggest" role="listbox">' + r.articles.map(function (a, i) {
          return '<a role="option" id="sugg-' + i + '" href="' + NH.tpl.href(a) + '" data-q="' + esc(q) + '">' +
            '<img src="' + esc(U.safeUrl(a.image) || U.placeholder(a.id, a.category)) + '" data-ph="' + esc(U.placeholder(a.id, a.category)) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' +
            '<span><span class="t">' + U.highlight(a.title, q) + '</span>' + NH.tpl.meta(a, { source: true }).replace(/<a class="meta__cat"[^>]*>/, '<span class="meta__cat">').replace('</a>', '</span>') + '</span></a>';
        }).join('') + '</div>';
      input.setAttribute('aria-expanded', 'true');
    }).catch(function (err) {
      if (seq !== reqSeq) return;
      body.innerHTML = '<div class="search-empty"><strong>Search is unavailable</strong>' + esc(err.message || 'Please try again.') + '</div>';
    });
  }, 250);

  function open(prefill) {
    if (!overlay) bind();
    lastFocus = document.activeElement;
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () { overlay.classList.add('is-open'); });
    input.value = prefill || '';
    input.placeholder = NH.t('searchPlaceholder');
    if (input.value) suggest(); else renderRecent();
    setTimeout(function () { input.focus(); }, 30);
  }
  function close() {
    overlay.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(function () { overlay.hidden = true; }, 200);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function bind() {
    overlay = buildOverlay();
    input = U.qs('#nh-search-input', overlay);
    body = U.qs('#nh-search-results', overlay);
    input.addEventListener('input', suggest);
    U.qsa('[data-sf]', overlay).forEach(function (s) { s.addEventListener('change', suggest); });
    U.qs('form', overlay).addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (q.length < 2) { input.focus(); return; }
      remember(q);
      location.href = 'search.html?' + new URLSearchParams(Object.assign({ q: q }, filters()));
    });
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-close-search]')) { close(); return; }
      var r = e.target.closest('[data-recent]');
      if (r) { input.value = r.dataset.recent; suggest(); input.focus(); return; }
      if (e.target.closest('[data-clear-recent]')) { U.store.set(RECENT_KEY, []); renderRecent(); return; }
      var link = e.target.closest('a[data-q]');
      if (link) remember(link.dataset.q);
    });
    overlay.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      var opts = U.qsa('[role="option"]', overlay);
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length) {
        e.preventDefault();
        activeIdx = (activeIdx + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
        opts.forEach(function (o, i) { o.classList.toggle('is-active', i === activeIdx); o.setAttribute('aria-selected', String(i === activeIdx)); });
        input.setAttribute('aria-activedescendant', opts[activeIdx].id);
        opts[activeIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && activeIdx >= 0 && opts[activeIdx] && document.activeElement === input) {
        e.preventDefault();
        remember(input.value);
        location.href = opts[activeIdx].href;
      } else if (e.key === 'Tab') {
        // keep focus inside the dialog
        var f = U.qsa('input, select, button, a[href]', overlay).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  /* ------------------------------------------------------------ search page */
  function searchPage() {
    var p = new URLSearchParams(location.search);
    var q = (p.get('q') || '').trim();
    var form = U.qs('[data-search-form]');
    var o = optionsHtml();
    var cat = U.qs('[data-filter="category"]'), src = U.qs('[data-filter="source"]'), lang = U.qs('[data-filter="language"]');
    cat.innerHTML = o.category; src.innerHTML = o.source; lang.innerHTML = o.language;
    cat.value = p.get('category') || ''; src.value = p.get('source') || ''; lang.value = p.get('language') || '';
    U.qs('[name="q"]', form).value = q;
    var count = U.qs('[data-count]');
    var listEl = U.qs('[data-feed]');
    var title = U.qs('[data-page-title]');

    NH.seo.set({ title: (q ? '“' + q + '” — ' : '') + 'Search — NEWSHUB.MY', robots: 'noindex, follow', path: '/search.html' });

    if (q.length < 2) {
      title.textContent = 'Search';
      listEl.innerHTML = '<div class="search-empty">' + ICON_SEARCH + '<strong>What are you looking for?</strong>Enter at least two characters to search Malaysian news.</div>';
      U.qs('[data-feed-more]').hidden = true;
    } else {
      remember(q);
      title.innerHTML = 'Results for <em style="font-style:normal;color:var(--red)">“' + esc(q) + '”</em>';
      var feed = new NH.Feed(listEl, U.qs('[data-feed-more]'), { q: q, category: cat.value || undefined, source: src.value || undefined, language: lang.value || undefined }, {
        path: '/news/search', limit: 12, highlight: q,
        empty: '<div class="search-empty">' + ICON_SEARCH + '<strong>No results for “' + esc(q) + '”</strong>Check the spelling, use fewer words, or remove a filter.</div>',
        onCount: function (n) { count.textContent = n + (n === 1 ? ' result' : ' results'); },
      });
      feed.next();
      [cat, src, lang].forEach(function (s) {
        s.addEventListener('change', function () {
          var np = new URLSearchParams({ q: q });
          if (cat.value) np.set('category', cat.value);
          if (src.value) np.set('source', src.value);
          if (lang.value) np.set('language', lang.value);
          history.replaceState(null, '', '?' + np);
          feed.reset({ q: q, category: cat.value || undefined, source: src.value || undefined, language: lang.value || undefined });
        });
      });
    }
    NH.widgets.all();
  }
  NH.pages = NH.pages || {};
  NH.pages.search = searchPage;

  NH.search = {
    open: open,
    init: function () {
      U.qsa('[data-open-search]').forEach(function (b) {
        b.addEventListener('click', function (e) { e.preventDefault(); open(b.dataset.prefill || ''); });
      });
      // Typing in the homepage search field opens the overlay with live suggestions.
      U.qsa('[data-hero-search]').forEach(function (inp) {
        inp.addEventListener('input', function () { if (inp.value.trim().length >= 1) { var v = inp.value; inp.value = ''; open(v); } });
      });
      document.addEventListener('keydown', function (e) {
        var tag = (document.activeElement && document.activeElement.tagName) || '';
        if ((e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
          e.preventDefault();
          open();
        }
      });
    },
  };
})();
