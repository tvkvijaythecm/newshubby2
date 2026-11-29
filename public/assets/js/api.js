/* NEWSHUB.MY — configuration, utilities and API client.
 * Classic script (no modules) so pages also open from file:// for previewing.
 * When the API cannot be reached the site switches to clearly-labelled DEMO content.
 */
(function () {
  'use strict';
  var NH = (window.NH = window.NH || {});

  NH.config = {
    apiBase: '', // same origin: the Worker serves /api/*
    siteUrl: 'https://newshub.my',
    contactEmail: 'editorial@newshub.my',
    // Add your official profile URLs. Empty entries are hidden automatically (no dead links).
    social: { facebook: '', instagram: '', x: '', youtube: '', tiktok: '', telegram: '' },
    autoRefreshMs: 120000,
    requestTimeoutMs: 15000, // covers a cold server start, which syncs the feeds first
  };

  NH.CATEGORIES = [
    { slug: 'malaysia', en: 'Malaysia', ms: 'Malaysia', zh: '马来西亚', desc: 'Verified local developments, public announcements and Malaysian digital affairs.' },
    { slug: 'cybercrime', en: 'Cybercrime & Scams', ms: 'Jenayah Siber & Penipuan', zh: '网络犯罪与诈骗', desc: 'Online scams, phishing, identity theft, data breaches and account hijacking — reported by Malaysian publishers.' },
    { slug: 'technology', en: 'Technology', ms: 'Teknologi', zh: '科技', desc: 'Software, operating systems, cloud computing and digital innovation.' },
    { slug: 'gadgets', en: 'Gadgets & Reviews', ms: 'Gajet & Ulasan', zh: '数码与评测', desc: 'Smartphones, laptops, wearables, tablets and consumer electronics.' },
    { slug: 'telco', en: 'Telecommunications', ms: 'Telekomunikasi', zh: '电信', desc: 'Maxis, CelcomDigi, U Mobile, YES, Unifi, 5G and broadband updates.' },
    { slug: 'digital-security', en: 'Digital Security', ms: 'Keselamatan Digital', zh: '数字安全', desc: 'Security updates, privacy, vulnerabilities and practical protection advice.' },
    { slug: 'ai', en: 'Artificial Intelligence', ms: 'Kecerdasan Buatan', zh: '人工智能', desc: 'AI products, research and how AI is being used in Malaysia.' },
    { slug: 'business', en: 'Business & Digital Economy', ms: 'Perniagaan & Ekonomi Digital', zh: '商业与数字经济', desc: 'E-commerce, fintech, investment and the digital economy.' },
  ];
  NH.SOURCES = [
    { slug: 'lowyat', name: 'Lowyat.NET', homepage: 'https://www.lowyat.net' },
    { slug: 'soyacincau', name: 'SoyaCincau', homepage: 'https://soyacincau.com' },
    { slug: 'wiser', name: 'Wiser.my', homepage: 'https://wiser.my' },
    { slug: 'klgadgetguy', name: 'KL Gadget Guy', homepage: 'https://klgadgetguy.com' },
    { slug: 'zinggadget', name: 'Zing Gadget', homepage: 'https://zinggadget.com' },
  ];

  /* ------------------------------------------------------------------ utils */
  var U = (NH.util = {});
  U.qs = function (s, el) { return (el || document).querySelector(s); };
  U.qsa = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.safeUrl = function (u) {
    if (!u) return '';
    if (u.indexOf('data:image/svg+xml') === 0) return u;
    try {
      var p = new URL(u, location.href);
      return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : '';
    } catch (e) { return ''; }
  };
  /**
   * Allow-list HTML sanitiser for CMS content (pages, NEWSHUB stories).
   * Keeps basic formatting, links (http/https/mailto/tel/relative) and images (https); drops everything else.
   */
  var SAFE_TAGS = { P: 1, BR: 1, H2: 1, H3: 1, H4: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, S: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, A: 1, IMG: 1, FIGURE: 1, FIGCAPTION: 1, HR: 1, SPAN: 1, SMALL: 1, SUB: 1, SUP: 1, CODE: 1, PRE: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TH: 1, TD: 1 };
  var DROP_WITH_CONTENT = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, MATH: 1, FORM: 1, INPUT: 1, BUTTON: 1, TEXTAREA: 1, SELECT: 1 };
  function safeHref(v) {
    v = String(v || '').trim();
    if (/^(mailto:|tel:)/i.test(v)) return v;
    if (/^(\/|#|\?|[a-z0-9-]+\.html)/i.test(v) && !/^\/\//.test(v)) return v;
    return /^https?:\/\//i.test(v) ? U.safeUrl(v) : '';
  }
  U.sanitizeHtml = function (html) {
    var doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    var root = doc.body.firstChild;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1) { n.remove(); return; }
        if (DROP_WITH_CONTENT[n.tagName]) { n.remove(); return; }
        walk(n);
        if (n.tagName === 'DIV' || n.tagName === 'SECTION' || n.tagName === 'ARTICLE') {
          // Block wrappers (e.g. from contenteditable) become paragraphs, unless they hold other blocks.
          var hasBlock = n.querySelector('p,h2,h3,h4,ul,ol,blockquote,table,figure,pre,hr');
          var repl = doc.createElement(hasBlock ? 'span' : 'p');
          while (n.firstChild) repl.appendChild(n.firstChild);
          n.parentNode.replaceChild(repl, n);
          if (hasBlock) { while (repl.firstChild) repl.parentNode.insertBefore(repl.firstChild, repl); repl.remove(); }
          return;
        }
        if (!SAFE_TAGS[n.tagName]) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); return; }
        Array.prototype.slice.call(n.attributes).forEach(function (a) {
          var name = a.name.toLowerCase();
          var keep = (name === 'href' && n.tagName === 'A') || ((name === 'src' || name === 'alt') && n.tagName === 'IMG') ||
            name === 'id' || (name === 'class' && /^(note|lead)$/.test(a.value)) || name === 'colspan' || name === 'rowspan';
          if (!keep) n.removeAttribute(a.name);
        });
        if (n.tagName === 'A') {
          var href = safeHref(n.getAttribute('href'));
          if (!href) n.removeAttribute('href'); else n.setAttribute('href', href);
          if (/^https?:/i.test(href) && new URL(href).host !== location.host) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
        }
        if (n.tagName === 'IMG') {
          var src = U.safeUrl(n.getAttribute('src'));
          if (!/^https:/i.test(src)) { n.remove(); return; }
          n.setAttribute('src', src); n.setAttribute('loading', 'lazy');
        }
      });
    })(root);
    // Loose top-level text and inline elements go into paragraphs.
    var BLOCK = /^(P|H2|H3|H4|UL|OL|BLOCKQUOTE|FIGURE|HR|PRE|TABLE)$/;
    var run = null;
    Array.prototype.slice.call(root.childNodes).forEach(function (n) {
      var inline = n.nodeType === 3 ? /\S/.test(n.nodeValue) : (n.nodeType === 1 && !BLOCK.test(n.tagName));
      if (n.nodeType === 1 && n.tagName === 'BR' && !run) { n.remove(); return; }
      if (inline) { if (!run) { run = doc.createElement('p'); root.insertBefore(run, n); } run.appendChild(n); }
      else run = null;
    });
    return root.innerHTML;
  };
  U.debounce = function (fn, ms) {
    var t;
    return function () { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms); };
  };
  U.store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  U.initials = function (name) {
    var parts = String(name || 'NH').replace(/[^\p{L}\p{N}\s.]/gu, '').split(/[\s.]+/).filter(Boolean);
    return ((parts[0] || 'N')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  };
  U.lang = function () { return document.documentElement.getAttribute('data-ui-lang') || 'en'; };
  U.locale = function () { return { en: 'en-MY', ms: 'ms-MY', zh: 'zh-MY' }[U.lang()] || 'en-MY'; };
  U.formatDate = function (iso, opts) {
    try {
      return new Intl.DateTimeFormat(U.locale(), Object.assign({ timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }, opts || {})).format(new Date(iso));
    } catch (e) { return ''; }
  };
  U.timeAgo = function (iso) {
    var d = new Date(iso).getTime();
    if (!d) return '';
    var s = Math.round((Date.now() - d) / 1000);
    try {
      var rtf = new Intl.RelativeTimeFormat(U.locale(), { numeric: 'auto' });
      if (s < 60) return rtf.format(0, 'second');
      if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
      if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
      if (s < 7 * 86400) return rtf.format(-Math.round(s / 86400), 'day');
    } catch (e) { /* fall through */ }
    return U.formatDate(iso, { hour: undefined, minute: undefined });
  };
  U.catLabel = function (slug) {
    var c = NH.CATEGORIES.find(function (x) { return x.slug === slug; });
    return c ? c[U.lang()] || c.en : slug;
  };
  /** Escape text, then wrap matches of q in <mark>. */
  U.highlight = function (text, q) {
    var safe = U.esc(text);
    if (!q) return safe;
    var terms = String(q).trim().split(/\s+/).filter(function (t) { return t.length > 1; }).map(function (t) {
      return U.esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    if (!terms.length) return safe;
    return safe.replace(new RegExp('(' + terms.join('|') + ')', 'gi'), '<mark>$1</mark>');
  };

  /** Generated editorial placeholder artwork (used for demo items and broken images). */
  var PALETTES = {
    malaysia: ['#002B5B', '#D90429', '#F5C518'], cybercrime: ['#1a0a12', '#D90429', '#ff8a9c'],
    technology: ['#002B5B', '#0057B8', '#7fb3ff'], gadgets: ['#111827', '#0057B8', '#D90429'],
    telco: ['#00203f', '#0057B8', '#22d3ee'], 'digital-security': ['#04172e', '#16a34a', '#0057B8'],
    ai: ['#120b2e', '#7c3aed', '#0057B8'], business: ['#002B5B', '#0f766e', '#F5C518'],
  };
  U.placeholder = function (seed, category) {
    var p = PALETTES[category] || PALETTES.technology;
    var n = 0;
    for (var i = 0; i < String(seed).length; i++) n = (n * 31 + String(seed).charCodeAt(i)) >>> 0;
    var a = 80 + (n % 260), b = 40 + ((n >> 4) % 220), r = 90 + ((n >> 8) % 140);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice">' +
      '<defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#fff" stroke-opacity=".07"/></pattern>' +
      '<linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p[0] + '"/><stop offset="1" stop-color="' + p[1] + '" stop-opacity=".85"/></linearGradient></defs>' +
      '<rect width="800" height="500" fill="' + p[0] + '"/><rect width="800" height="500" fill="url(#l)" opacity=".7"/><rect width="800" height="500" fill="url(#g)"/>' +
      '<circle cx="' + (400 + a) + '" cy="' + b + '" r="' + r + '" fill="' + p[2] + '" opacity=".55"/>' +
      '<circle cx="' + (a + 60) + '" cy="' + (380 + (n % 60)) + '" r="' + (r * 1.4) + '" fill="none" stroke="' + p[2] + '" stroke-opacity=".5" stroke-width="2"/>' +
      '<path d="M0 ' + (360 + (n % 80)) + ' L800 ' + (220 + (n % 120)) + ' L800 500 L0 500Z" fill="#000" opacity=".18"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  /* ------------------------------------------------------------- demo data */
  var DEMO_SOURCE = { source: 'Demo data', source_slug: 'demo' };
  var demoCache = null;
  function demoArticles() {
    if (demoCache) return demoCache;
    var list = [];
    var t = Date.now();
    var k = 0;
    NH.CATEGORIES.forEach(function (c, ci) {
      for (var i = 1; i <= 6; i++) {
        k++;
        var id = 'demo-' + k;
        list.push(Object.assign({
          id: id,
          title: 'Demo · ' + c.en + ' story placeholder ' + i,
          excerpt: 'Demonstration content, not real news. When the NEWSHUB.MY API is connected, this card shows a live headline, a short excerpt and a link to the original article from a Malaysian publisher.',
          image: U.placeholder(id, c.slug),
          author: null,
          category: c.slug,
          language: 'en',
          published_at: new Date(t - (i * 8 + ci) * 37 * 60000).toISOString(),
          original_url: '',
          type: 'demo',
          demo: true,
          breaking: false,
        }, DEMO_SOURCE));
      }
    });
    list.sort(function (a, b) { return b.published_at.localeCompare(a.published_at); });
    demoCache = list;
    return list;
  }

  function demoResponse(path, params) {
    var all = demoArticles();
    params = params || {};
    var now = new Date().toISOString();
    if (path === '/news/sources') {
      return { success: true, demo: true, total: NH.SOURCES.length, last_sync: null, sources: NH.SOURCES.map(function (s) { return Object.assign({ status: 'unknown', articles: 0, last_success_at: null }, s); }) };
    }
    var m = path.match(/^\/news\/(demo-\d+)$/);
    if (m) {
      var a = all.find(function (x) { return x.id === m[1]; });
      if (!a) { var e = new Error('Not found'); e.status = 404; throw e; }
      return { success: true, demo: true, article: a, related: all.filter(function (x) { return x.category === a.category && x.id !== a.id; }).slice(0, 6) };
    }
    if (/^\/news\/[a-z0-9]+-\d+$/.test(path)) { var e2 = new Error('Not found'); e2.status = 404; throw e2; }
    var cat = params.category;
    var seg = path.replace(/^\/news\/?/, '');
    if (seg && NH.CATEGORIES.some(function (c) { return c.slug === seg; })) cat = seg;
    var items = all.filter(function (x) {
      if (cat && x.category !== cat) return false;
      if (params.language && x.language !== params.language) return false;
      if (params.source && params.source !== 'demo') return false;
      if (params.q) {
        var q = String(params.q).toLowerCase();
        if ((x.title + ' ' + x.excerpt).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });
    if (params.sort === 'asc') items = items.slice().reverse();
    if (seg === 'trending') items = all.filter(function (_, i) { return i % 3 === 0; });
    var page = +params.page || 1, limit = +params.limit || 20;
    return {
      success: true, demo: true, total: items.length, page: page, limit: limit, updated_at: now,
      basis: seg === 'trending' ? 'demo' : undefined, breaking: [], query: params.q,
      articles: items.slice((page - 1) * limit, page * limit),
    };
  }

  /* ------------------------------------------------------------ API client */
  NH.state = { demo: false, live: false };

  function buildUrl(path, params) {
    var qs = Object.keys(params || {}).filter(function (k) { return params[k] !== undefined && params[k] !== null && params[k] !== ''; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    return NH.config.apiBase + '/api' + path + (qs ? '?' + qs : '');
  }

  function request(path, params, init) {
    if (location.protocol === 'file:') return Promise.reject(new Error('offline-preview'));
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, NH.config.requestTimeoutMs) : null;
    return fetch(buildUrl(path, params), Object.assign({ headers: { Accept: 'application/json' }, signal: ctrl && ctrl.signal }, init || {}))
      .then(function (res) {
        clearTimeout(timer);
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok || body.success === false) {
            var err = new Error((body.error && body.error.message) || 'Request failed (' + res.status + ')');
            err.status = res.status;
            err.body = body;
            throw err;
          }
          return body;
        });
      }, function (err) { clearTimeout(timer); throw err; });
  }

  /** Retry once after a short pause on network errors, timeouts and 5xx (e.g. a server waking up). */
  function requestWithRetry(path, params) {
    return request(path, params).catch(function (err) {
      if (err.status && err.status < 500) throw err;
      return new Promise(function (r) { setTimeout(r, 1200); }).then(function () { return request(path, params); });
    });
  }

  function enterDemo() {
    // Never switch to demo cards once real news has loaded on this page.
    if (NH.state.demo || NH.state.live) return;
    NH.state.demo = true;
    document.dispatchEvent(new CustomEvent('nh:demo'));
  }

  NH.api = {
    raw: request,
    /**
     * GET with graceful fallback. If the API is unreachable (or has no data yet),
     * labelled demo content is returned instead so the layout still works.
     */
    get: function (path, params, opts) {
      opts = opts || {};
      if (/^\/news\/demo-\d+$/.test(path)) { enterDemo(); } // links to demo cards
      if (NH.state.demo && !opts.noDemo) {
        try { return Promise.resolve(demoResponse(path, params)); } catch (e) { return Promise.reject(e); }
      }
      return requestWithRetry(path, params).then(function (body) {
        if (Array.isArray(body.articles) && body.total > 0) NH.state.live = true;
        var empty = Array.isArray(body.articles) && body.total === 0 && !params?.q && !params?.source && !params?.language && path !== '/news/trending';
        if (empty && opts.demoWhenEmpty) {
          enterDemo();
          return demoResponse(path, params);
        }
        return body;
      }, function (err) {
        if (err.status && err.status >= 400 && err.status < 500) throw err; // real client error (e.g. 404)
        if (opts.noDemo || NH.state.live) throw err; // real news is on screen: show this section's error, keep the rest
        enterDemo();
        return demoResponse(path, params);
      });
    },
    post: function (path, data) {
      if (location.protocol === 'file:') return Promise.reject(new Error('Forms need the NEWSHUB.MY API. Run `npm run preview` or deploy to Cloudflare.'));
      return request(path, null, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
    },
    view: function (id) {
      if (!id || /^demo-/.test(id) || NH.state.demo) return;
      try {
        var url = buildUrl('/news/' + encodeURIComponent(id) + '/view');
        fetch(url, { method: 'POST', keepalive: true }).catch(function () {});
      } catch (e) { /* ignore */ }
    },
  };
})();
