/* NEWSHUB.MY — card templates and page controllers (home, category, article). */
(function () {
  'use strict';
  var NH = window.NH;
  var U = NH.util;
  var esc = U.esc;
  NH.pages = NH.pages || {};

  /* ============================================================ templates */
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
  var T = (NH.tpl = {});

  T.href = function (a) { return 'article.html?id=' + encodeURIComponent(a.id); };

  T.img = function (a, opts) {
    opts = opts || {};
    var src = U.safeUrl(a.image) || U.placeholder(a.id, a.category);
    return '<img src="' + esc(src) + '" alt="" ' + (opts.eager ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"') +
      ' decoding="async" referrerpolicy="no-referrer" data-ph="' + esc(U.placeholder(a.id, a.category)) + '" width="800" height="500">';
  };

  T.meta = function (a, opts) {
    opts = opts || {};
    var parts = [];
    if (a.breaking) parts.push('<span class="tag-breaking">BREAKING</span>');
    if (a.demo) parts.push('<span class="tag-demo">DEMO</span>');
    if (!opts.noCat) parts.push('<a class="meta__cat" href="category.html?c=' + esc(a.category) + '">' + esc(U.catLabel(a.category)) + '</a>');
    if (opts.source) parts.push('<span>' + esc(a.source) + '</span>');
    parts.push('<time datetime="' + esc(a.published_at) + '" title="' + esc(U.formatDate(a.published_at)) + '">' + esc(U.timeAgo(a.published_at)) + '</time>');
    return '<div class="meta">' + parts.join('<span class="meta__dot" aria-hidden="true"></span>') + '</div>';
  };

  T.byline = function (a) {
    var who = a.author || a.source;
    return '<div class="byline"><span class="byline__avatar" aria-hidden="true">' + esc(U.initials(who)) + '</span>' +
      '<span class="byline__text">' + (a.author ? '<b>' + esc(a.author) + '</b> <span>· ' + esc(a.source) + '</span>' : '<b>' + esc(a.source) + '</b>') + '</span></div>';
  };

  function notch(size, btnClass) {
    return '<span class="notch ' + (size || '') + '" aria-hidden="true"><span class="arrow-btn ' + (btnClass || '') + '">' + ARROW + '</span></span>';
  }
  T.notch = notch;

  function titleLink(a, cls) {
    return '<a class="card__link" href="' + T.href(a) + '">' + esc(a.title) + '</a>';
  }

  T.feature = function (a) {
    return '<article class="card feature-card">' +
      '<div class="card__media">' + T.img(a, { eager: true }) + '</div>' +
      '<div class="feature-card__body">' + T.meta(a, { source: true }) +
      '<h2 class="feature-card__title">' + titleLink(a) + '</h2>' +
      '<p class="feature-card__excerpt clamp-2">' + esc(a.excerpt) + '</p>' + T.byline(a) + '</div>' +
      notch('notch--lg', 'arrow-btn--lg arrow-btn--red') + '</article>';
  };

  T.row = function (a, opts) {
    opts = opts || {};
    return '<article class="card row-card">' +
      '<div class="card__media">' + T.img(a, opts) + notch('', 'arrow-btn--sm') + '</div>' +
      '<div class="row-card__body">' + T.meta(a) +
      '<h3 class="card__title clamp-2">' + titleLink(a) + '</h3>' +
      '<p class="card__excerpt clamp-2">' + esc(a.excerpt) + '</p>' + T.byline(a) + '</div></article>';
  };

  T.lead = function (a) {
    return '<article class="card lead-split">' +
      '<div class="card__media">' + T.img(a) + notch('notch--md', 'arrow-btn--light arrow-btn--ring') + '</div>' +
      '<div class="lead-split__body">' + T.meta(a, { source: true }) +
      '<h3 class="lead-split__title">' + titleLink(a) + '</h3>' +
      '<p class="lead-split__excerpt clamp-3">' + esc(a.excerpt) + '</p>' + T.byline(a) + '</div></article>';
  };

  T.mini = function (a) {
    return '<article class="card mini-card">' +
      '<div class="card__media">' + T.img(a) + notch('', 'arrow-btn--sm arrow-btn--light') + '</div>' +
      '<div class="mini-card__body">' + T.meta(a) + '<h3 class="card__title clamp-3">' + titleLink(a) + '</h3>' + T.byline(a) + '</div></article>';
  };

  T.highlight = function (a) {
    return '<article class="card highlight-lead">' +
      '<div class="card__media">' + T.img(a) + '</div>' +
      '<div class="highlight-lead__body">' + T.meta(a, { source: true }) +
      '<h3 class="highlight-lead__title">' + titleLink(a) + '</h3>' +
      '<p class="highlight-lead__excerpt clamp-2">' + esc(a.excerpt) + '</p>' + T.byline(a) + '</div>' +
      notch('notch--lg', 'arrow-btn--lg arrow-btn--ring') + '</article>';
  };

  T.vcard = function (a) {
    return '<article class="card v-card">' +
      '<div class="card__media">' + T.img(a) + notch('', '') + '</div>' + T.meta(a) +
      '<h3 class="card__title clamp-3">' + titleLink(a) + '</h3>' +
      '<p class="card__excerpt clamp-3">' + esc(a.excerpt) + '</p>' + T.byline(a) + '</article>';
  };

  T.feed = function (a, q) {
    return '<article class="card feed-item">' +
      '<div class="card__media">' + T.img(a) + '</div>' +
      '<div class="feed-item__body">' + T.meta(a, { source: true }) +
      '<h3 class="card__title"><a class="card__link" href="' + T.href(a) + '">' + U.highlight(a.title, q) + '</a></h3>' +
      '<p class="card__excerpt clamp-2">' + U.highlight(a.excerpt, q) + '</p>' + T.byline(a) + '</div></article>';
  };

  T.catLead = function (a) {
    return '<article class="card cat-lead">' +
      '<div class="card__media">' + T.img(a) + notch('', '') + '</div>' + T.meta(a, { noCat: true, source: true }) +
      '<h3 class="card__title">' + titleLink(a) + '</h3>' +
      '<p class="card__excerpt clamp-2">' + esc(a.excerpt) + '</p></article>';
  };

  T.listItem = function (a) {
    return '<article class="card list-item">' +
      '<div class="card__media">' + T.img(a) + '</div>' +
      '<div class="list-item__body"><h3 class="card__title clamp-3">' + titleLink(a) + '</h3>' + T.meta(a, { noCat: true, source: true }) + '</div></article>';
  };

  T.numbered = function (items) {
    return '<ol class="numbered">' + items.map(function (a) {
      return '<li><div><a href="' + T.href(a) + '">' + esc(a.title) + '</a>' + T.meta(a, { source: true, noCat: true }) + '</div></li>';
    }).join('') + '</ol>';
  };

  T.alerts = function (items) {
    var icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/></svg>';
    return '<ul class="alerts">' + items.map(function (a) {
      return '<li>' + icon + '<div><a href="' + T.href(a) + '">' + esc(a.title) + '</a>' + T.meta(a, { source: true, noCat: true }) + '</div></li>';
    }).join('') + '</ul>';
  };

  T.skeleton = function (kind, n) {
    var one = {
      row: '<div class="row-card"><div class="skeleton" style="min-height:104px"></div><div><div class="skeleton sk-line sk-line--w60"></div><div class="skeleton sk-line sk-line--lg"></div><div class="skeleton sk-line sk-line--w80"></div></div></div>',
      feed: '<div class="feed-item"><div class="skeleton" style="height:110px"></div><div><div class="skeleton sk-line sk-line--w60"></div><div class="skeleton sk-line sk-line--lg"></div><div class="skeleton sk-line"></div><div class="skeleton sk-line sk-line--w80"></div></div></div>',
      v: '<div class="v-card"><div class="skeleton" style="aspect-ratio:4/3.3"></div><div class="skeleton sk-line sk-line--lg"></div><div class="skeleton sk-line sk-line--w80"></div></div>',
      list: '<div><div class="skeleton sk-line"></div><div class="skeleton sk-line sk-line--w80"></div></div>',
    }[kind];
    return new Array(n + 1).join(one);
  };

  T.error = function (msg, retryId) {
    return '<div class="error-state" role="alert"><p>' + esc(msg || 'We could not load these stories right now.') + '</p>' +
      (retryId ? '<button class="btn btn--ghost btn--sm" type="button" data-retry="' + esc(retryId) + '">Try again</button>' : '') + '</div>';
  };

  // Swap broken publisher images for generated artwork (CSP-safe, no inline handlers).
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && img.dataset.ph && img.src !== img.dataset.ph) img.src = img.dataset.ph;
  }, true);

  function set(sel, html) { var el = typeof sel === 'string' ? U.qs(sel) : sel; if (el) el.innerHTML = html; return el; }
  function uniq(list) {
    var seen = {};
    return list.filter(function (a) { if (seen[a.id]) return false; seen[a.id] = 1; return true; });
  }
  NH.reveal = function (root) { if (NH.animations) NH.animations.observe(root); };

  /* ============================================================ shared widgets */
  NH.widgets = {
    trending: function (el, limit) {
      if (!el) return;
      var body = U.qs('[data-body]', el), note = U.qs('[data-note]', el);
      set(body, T.skeleton('list', 5));
      NH.api.get('/news/trending', { limit: limit || 6 }).then(function (r) {
        if (r.basis === 'page_views' && r.articles.length >= 3) {
          if (note) note.textContent = NH.t('mostRead');
          set(body, T.numbered(r.articles));
          return;
        }
        // Not enough first-party analytics yet: show most recent, and say so.
        return NH.api.get('/news/latest', { limit: limit || 6 }).then(function (l) {
          if (note) note.textContent = NH.t('mostRecent');
          set(body, l.articles.length ? T.numbered(l.articles) : '<p class="empty-note">No stories yet.</p>');
        });
      }).catch(function () { set(body, T.error()); });
    },
    alerts: function (el) {
      if (!el) return;
      var body = U.qs('[data-body]', el);
      set(body, T.skeleton('list', 4));
      Promise.all([
        NH.api.get('/news/digital-security', { limit: 4 }),
        NH.api.get('/news/cybercrime', { limit: 4 }),
      ]).then(function (rs) {
        var items = uniq(rs[0].articles.concat(rs[1].articles)).sort(function (a, b) { return b.published_at.localeCompare(a.published_at); }).slice(0, 5);
        set(body, items.length ? T.alerts(items) : '<p class="widget__foot">No security alerts right now.</p>');
      }).catch(function () { set(body, '<p class="widget__foot">Alerts are temporarily unavailable.</p>'); });
    },
    categories: function (el) {
      if (!el) return;
      set(U.qs('[data-body]', el), '<div class="chips">' + NH.CATEGORIES.map(function (c) {
        return '<a class="chip" href="category.html?c=' + c.slug + '">' + esc(c[U.lang()] || c.en) + '</a>';
      }).join('') + '</div>');
    },
    sources: function (el) {
      if (!el) return;
      var body = U.qs('[data-body]', el), foot = U.qs('[data-foot]', el);
      NH.api.get('/news/sources').then(function (r) {
        set(body, '<ul class="sources">' + r.sources.map(function (s) {
          return '<li><span class="status-dot" data-status="' + esc(s.status) + '" title="Feed status: ' + esc(s.status) + '"></span>' +
            '<a href="category.html?c=latest&amp;source=' + esc(s.slug) + '">' + esc(s.name) + '</a>' +
            '<a href="' + esc(U.safeUrl(s.homepage)) + '" target="_blank" rel="noopener" aria-label="Visit ' + esc(s.name) + ' website"><small>Visit ↗</small></a></li>';
        }).join('') + '</ul>');
        if (foot) {
          foot.textContent = r.last_sync && r.last_sync.finished_at
            ? 'Last synchronised ' + U.timeAgo(r.last_sync.finished_at) + ' · every 10 minutes'
            : (r.demo ? 'Feed status unavailable in preview mode.' : 'Waiting for the first synchronisation.');
        }
      }).catch(function () { set(body, '<p class="widget__foot">Source directory unavailable.</p>'); });
    },
    all: function (root) {
      root = root || document;
      NH.widgets.trending(U.qs('[data-widget="trending"]', root));
      NH.widgets.alerts(U.qs('[data-widget="alerts"]', root));
      NH.widgets.categories(U.qs('[data-widget="categories"]', root));
      NH.widgets.sources(U.qs('[data-widget="sources"]', root));
    },
  };

  /* ============================================================ ticker */
  function renderTicker(items, breaking) {
    var el = U.qs('[data-ticker]');
    if (!el) return;
    var label = U.qs('.ticker__label', el);
    var list = breaking && breaking.length ? breaking : items;
    if (label) {
      label.classList.toggle('is-breaking', !!(breaking && breaking.length));
      label.setAttribute('data-i18n', breaking && breaking.length ? 'breaking' : 'inTheLoop');
      label.textContent = NH.t(breaking && breaking.length ? 'breaking' : 'inTheLoop');
    }
    var html = list.map(function (a) {
      return '<span class="ticker__item"><a href="' + T.href(a) + '">' + esc(a.title) + '</a><small>' + esc(a.source) + '</small></span>';
    }).join('');
    var track = U.qs('.ticker__track', el);
    // Content is duplicated so the CSS loop is seamless; the copy is hidden from assistive tech.
    track.innerHTML = '<span>' + html + '</span><span aria-hidden="true">' + html.replace(/<a /g, '<a tabindex="-1" ') + '</span>';
    track.style.setProperty('--ticker-dur', Math.max(30, list.length * 7) + 's');
    var pause = U.qs('.ticker__pause', el);
    if (pause && !pause._bound) {
      pause._bound = true;
      pause.addEventListener('click', function () {
        var paused = el.classList.toggle('is-paused');
        pause.setAttribute('aria-pressed', String(paused));
        pause.setAttribute('aria-label', paused ? 'Play headlines' : 'Pause headlines');
        pause.innerHTML = paused ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
      });
    }
  }

  /* ============================================================ feed with load more */
  function Feed(listEl, moreBtn, params, opts) {
    this.list = listEl; this.more = moreBtn; this.params = params; this.page = 0; this.opts = opts || {}; this.loading = false;
    var self = this;
    if (moreBtn) moreBtn.addEventListener('click', function () { self.next(); });
  }
  Feed.prototype.reset = function (params) { this.params = params || this.params; this.page = 0; this.list.innerHTML = ''; return this.next(); };
  Feed.prototype.next = function () {
    if (this.loading) return Promise.resolve();
    var self = this;
    this.loading = true;
    this.page++;
    var sk = document.createElement('div');
    sk.innerHTML = T.skeleton('feed', 3);
    this.list.appendChild(sk);
    if (this.more) this.more.disabled = true;
    var p = Object.assign({}, this.params, { page: this.page, limit: this.opts.limit || 10 });
    return NH.api.get(this.opts.path || '/news', p, { demoWhenEmpty: this.opts.demoWhenEmpty }).then(function (r) {
      sk.remove();
      if (self.page === 1 && !r.articles.length) {
        self.list.innerHTML = self.opts.empty || '<p class="empty-note">No stories match these filters yet.</p>';
      } else {
        var frag = document.createElement('div');
        frag.innerHTML = r.articles.map(function (a) { return T.feed(a, self.opts.highlight); }).join('');
        while (frag.firstChild) self.list.appendChild(frag.firstChild);
      }
      if (self.opts.onCount) self.opts.onCount(r.total);
      var done = self.page * p.limit >= r.total;
      if (self.more) { self.more.hidden = done; self.more.disabled = false; }
      NH.reveal(self.list);
    }).catch(function (err) {
      sk.remove();
      self.page--;
      if (self.more) self.more.disabled = false;
      var box = document.createElement('div');
      box.innerHTML = T.error(err.status === 400 ? err.message : null);
      self.list.appendChild(box);
    }).then(function () { self.loading = false; });
  };
  NH.Feed = Feed;

  /* ============================================================ home */
  NH.pages.home = function () {
    var heroMain = U.qs('[data-hero-main]'), heroSide = U.qs('[data-hero-side]');
    var carousel = U.qs('[data-latest-carousel]');
    set(heroSide, T.skeleton('row', 4));
    set(carousel, T.skeleton('row', 3));
    set('[data-highlight-grid]', T.skeleton('v', 4));
    set('[data-popular-mini]', '');
    var topId = null;

    function loadTop() {
      return NH.api.get('/news/latest', { limit: 30 }, { demoWhenEmpty: true }).then(function (r) {
        var a = r.articles;
        topId = a[0] && a[0].id;
        if (!a.length) { set(heroMain, T.error('No stories have been synchronised yet. Please check back shortly.')); return r; }
        set(heroMain, T.feature(a[0]));
        set(heroSide, a.slice(1, 5).map(function (x) { return T.row(x, { eager: true }); }).join(''));
        set(carousel, a.slice(5, 15).map(function (x) { return T.row(x); }).join(''));
        renderTicker(a.slice(0, 12), r.breaking);
        NH.carousel && NH.carousel(U.qs('[data-carousel-root]'));
        loadPopular(a);
        loadHighlight(a);
        return r;
      }).catch(function () {
        set(heroMain, T.error(null, 'home'));
      });
    }

    function loadPopular(latest) {
      var head = U.qs('[data-popular-title]');
      NH.api.get('/news/trending', { limit: 4 }).then(function (r) {
        var items = r.basis === 'page_views' && r.articles.length >= 4 ? r.articles : null;
        if (head) {
          head.setAttribute('data-i18n', items ? 'popular' : 'topStories');
          head.textContent = NH.t(items ? 'popular' : 'topStories');
        }
        items = items || latest.slice(15, 19);
        if (!items.length) items = latest.slice(0, 4);
        set('[data-popular-lead]', items[0] ? T.lead(items[0]) : '');
        set('[data-popular-mini]', items.slice(1, 4).map(T.mini).join(''));
        NH.reveal(U.qs('.band-dark'));
      }).catch(function () {
        // Trending unavailable: fill the section from the latest stories instead of leaving it empty.
        var items = latest.slice(15, 19).length ? latest.slice(15, 19) : latest.slice(0, 4);
        if (head) { head.setAttribute('data-i18n', 'topStories'); head.textContent = NH.t('topStories'); }
        set('[data-popular-lead]', items[0] ? T.lead(items[0]) : '');
        set('[data-popular-mini]', items.slice(1, 4).map(T.mini).join(''));
        NH.reveal(U.qs('.band-dark'));
      });
    }

    function loadHighlight(latest) {
      Promise.all([
        NH.api.get('/news/cybercrime', { limit: 5 }),
        NH.api.get('/news/digital-security', { limit: 5 }),
      ]).then(function (rs) {
        var items = uniq(rs[0].articles.concat(rs[1].articles)).sort(function (a, b) { return b.published_at.localeCompare(a.published_at); });
        items = uniq(items.concat(latest.slice(19))).slice(0, 5);
        set('[data-highlight-lead]', items[0] ? T.highlight(items[0]) : '');
        set('[data-highlight-grid]', items.slice(1, 5).map(T.vcard).join(''));
        NH.reveal(U.qs('[data-highlight-grid]'));
      }).catch(function () { set('[data-highlight-grid]', T.error()); });
    }

    function loadSections() {
      var wrap = U.qs('[data-cat-sections]');
      if (!wrap) return;
      wrap.innerHTML = NH.CATEGORIES.map(function (c) {
        return '<section class="cat-section reveal" aria-labelledby="sec-' + c.slug + '" id="' + c.slug + '">' +
          '<div class="cat-section__head"><h2 class="cat-section__title" id="sec-' + c.slug + '">' + esc(c[U.lang()] || c.en) + '</h2>' +
          '<a class="view-all" href="category.html?c=' + c.slug + '"><span data-i18n="viewAll">' + esc(NH.t('viewAll')) + '</span> →</a></div>' +
          '<div class="cat-section__grid" data-cat="' + c.slug + '"><div class="skeleton" style="aspect-ratio:16/10"></div><div>' + T.skeleton('list', 3) + '</div></div></section>';
      }).join('');
      NH.CATEGORIES.forEach(function (c) {
        var grid = U.qs('[data-cat="' + c.slug + '"]', wrap);
        NH.api.get('/news/' + c.slug, { limit: 4 }).then(function (r) {
          if (!r.articles.length) { grid.innerHTML = '<p class="empty-note" style="grid-column:1/-1">No ' + esc(c.en) + ' stories in the last few days.</p>'; return; }
          grid.innerHTML = T.catLead(r.articles[0]) + '<div class="cat-list">' + r.articles.slice(1).map(T.listItem).join('') + '</div>';
        }).catch(function () { grid.innerHTML = T.error(); });
      });
      NH.reveal(wrap);
    }

    var feed = new Feed(U.qs('[data-feed]'), U.qs('[data-feed-more]'), {}, { limit: 8 });

    loadTop().then(function () {
      feed.next();
      loadSections();
      NH.widgets.all();
    });

    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-retry="home"]');
      if (t) loadTop();
    });

    // Automatic refresh: check for newer stories; never yank content from under the reader.
    var pill = U.qs('[data-new-stories]');
    setInterval(function () {
      if (NH.state.demo || document.hidden) return;
      NH.api.raw('/news/latest', { limit: 10 }).then(function (r) {
        var idx = r.articles.findIndex(function (a) { return a.id === topId; });
        var count = idx === -1 ? r.articles.length : idx;
        if (count > 0 && pill) {
          pill.hidden = false;
          U.qs('[data-count]', pill).textContent = String(count);
        }
      }).catch(function () { /* keep current content */ });
    }, NH.config.autoRefreshMs);
    if (pill) pill.addEventListener('click', function () {
      pill.hidden = true;
      loadTop().then(function () { feed.reset({}); });
    });

    document.addEventListener('nh:lang', function () { NH.widgets.categories(U.qs('[data-widget="categories"]')); });
  };

  /* ============================================================ category */
  NH.pages.category = function () {
    var p = new URLSearchParams(location.search);
    var slug = p.get('c') || 'latest';
    var cat = NH.CATEGORIES.find(function (c) { return c.slug === slug; });
    var special = { latest: { key: 'latest', desc: 'Every story from our partner publishers, newest first.' }, trending: { key: 'trending', desc: 'The most-read stories on NEWSHUB.MY over the last 48 hours.' } }[slug];
    if (!cat && !special) { slug = 'latest'; special = { key: 'latest', desc: 'Every story from our partner publishers, newest first.' }; }
    document.body.dataset.nav = cat ? ({ cybercrime: 'cybercrime', telco: 'telco', gadgets: 'gadgets', technology: 'technology', malaysia: 'malaysia', 'digital-security': 'digital-security', business: 'business' }[slug] || '') : slug;
    U.qsa('[data-nav-key]').forEach(function (a) { a.toggleAttribute('aria-current', false); if (a.dataset.navKey === document.body.dataset.nav) a.setAttribute('aria-current', 'page'); });

    var title = cat ? (cat[U.lang()] || cat.en) : NH.t(special.key);
    var desc = cat ? cat.desc : special.desc;
    set('[data-page-title]', esc(title));
    set('[data-page-desc]', esc(desc));
    set('[data-crumb]', esc(title));
    NH.seo.set({ title: title + ' — NEWSHUB.MY', description: desc, path: '/category.html?c=' + slug });
    NH.seo.breadcrumbs([{ name: 'Home', url: '/' }, { name: title, url: '/category.html?c=' + slug }]);

    var src = U.qs('[data-filter="source"]'), lang = U.qs('[data-filter="language"]'), sort = U.qs('[data-filter="sort"]');
    src.innerHTML = '<option value="">All sources</option>' + NH.SOURCES.map(function (s) { return '<option value="' + s.slug + '">' + esc(s.name) + '</option>'; }).join('');
    if (p.get('source')) src.value = p.get('source');
    if (p.get('language')) lang.value = p.get('language');
    if (p.get('sort')) sort.value = p.get('sort');
    var count = U.qs('[data-count]');

    var listEl = U.qs('[data-feed]'), more = U.qs('[data-feed-more]');
    var feed;
    function params() { return { source: src.value || undefined, language: lang.value || undefined, sort: sort.value }; }

    if (slug === 'trending') {
      U.qs('.filters').hidden = true;
      listEl.innerHTML = T.skeleton('feed', 5);
      more.hidden = true;
      NH.api.get('/news/trending', { limit: 30 }).then(function (r) {
        var items = r.articles;
        if (r.basis !== 'page_views' || !items.length) {
          return NH.api.get('/news/latest', { limit: 20 }).then(function (l) {
            listEl.innerHTML = '<p class="empty-note" style="margin-bottom:18px">Not enough reader data yet to rank stories — showing the most recent instead.</p>' + l.articles.map(function (a) { return T.feed(a); }).join('');
          });
        }
        listEl.innerHTML = items.map(function (a) { return T.feed(a); }).join('');
      }).catch(function () { listEl.innerHTML = T.error(); });
    } else {
      feed = new Feed(listEl, more, params(), {
        path: cat ? '/news/' + slug : '/news/latest', limit: 12, demoWhenEmpty: true,
        onCount: function (n) { if (count) count.textContent = n + (n === 1 ? ' story' : ' stories'); },
      });
      feed.next();
      [src, lang, sort].forEach(function (s) {
        s.addEventListener('change', function () {
          var q = new URLSearchParams(location.search);
          ['source', 'language', 'sort'].forEach(function (k, i) { var v = [src, lang, sort][i].value; if (v && !(k === 'sort' && v === 'desc')) q.set(k, v); else q.delete(k); });
          history.replaceState(null, '', '?' + q.toString());
          feed.reset(params());
        });
      });
    }
    NH.widgets.all();
  };

  /* ============================================================ article */
  NH.pages.article = function () {
    var id = new URLSearchParams(location.search).get('id');
    var root = U.qs('[data-article]');
    if (!id || !/^[a-z0-9]{2,20}-\d{1,12}$/.test(id)) { showMissing(); return; }

    function showMissing() {
      root.innerHTML = '<div class="error-state" style="margin:40px 0"><h1 class="section-title">Story not found</h1><p>This story may have been removed by its publisher or the link is incorrect.</p><a class="btn btn--red" href="/" style="margin-top:14px">Back to homepage</a></div>';
      NH.seo.set({ title: 'Story not found — NEWSHUB.MY', robots: 'noindex' });
    }

    NH.api.get('/news/' + id).then(function (r) {
      var a = r.article;
      var original = a.type === 'original';
      var catTitle = U.catLabel(a.category);
      var url = location.origin + '/article.html?id=' + encodeURIComponent(a.id);
      var readHref = U.safeUrl(a.original_url);
      var paras = Array.isArray(a.preview) ? a.preview.filter(function (p) { return p && typeof p === 'string'; }) : [];
      var ownBody = original && a.body_html ? U.sanitizeHtml(a.body_html) : '';
      var hasBody = paras.length > 0 || Boolean(ownBody);
      var words = (ownBody ? ownBody.replace(/<[^>]+>/g, ' ') : paras.join(' ')).split(/\s+/).filter(Boolean).length;
      var bodyHtml = ownBody
        ? '<section class="article__body" aria-label="Story">' +
            '<div class="article__meta-line"><span>NEWSHUB.MY</span><span class="meta__dot" aria-hidden="true"></span><span>' + Math.max(1, Math.round(words / 220)) + ' min read</span></div>' +
            '<div class="prose article__prose article__prose--full">' + ownBody + '</div></section>'
        : hasBody
        ? '<section class="article__body" aria-label="Story preview">' +
            '<div class="article__meta-line"><span>' + esc(original ? 'NEWSHUB.MY' : 'Preview from ' + a.source) + '</span><span class="meta__dot" aria-hidden="true"></span><span>' + Math.max(1, Math.round(words / 220)) + ' min read</span></div>' +
            '<div class="prose article__prose">' + paras.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>' +
            (!original && readHref ? '<a class="article__continue" href="' + esc(readHref) + '" target="_blank" rel="noopener"><span><small>Continue reading the full story on</small><b>' + esc(a.source) + '</b></span><span class="pill-link__icon" aria-hidden="true">' + ARROW + '</span></a>' : '') +
          '</section>'
        : '';

      root.innerHTML =
        '<nav aria-label="Breadcrumb"><ol class="breadcrumb"><li><a href="/">Home</a></li><li><a href="category.html?c=' + esc(a.category) + '">' + esc(catTitle) + '</a></li><li aria-current="page">' + esc(a.source) + '</li></ol></nav>' +
        '<header class="article__head">' +
          '<div class="article__kicker"><a class="label label--red" href="category.html?c=' + esc(a.category) + '">' + esc(catTitle) + '</a>' +
          (original ? '<span class="label label--outline">NEWSHUB.MY Original</span>' : '<span class="label label--blue">Aggregated · ' + esc(a.source) + '</span>') +
          (a.demo ? '<span class="tag-demo">DEMO</span>' : '') + (a.breaking ? '<span class="tag-breaking">BREAKING · VERIFIED</span>' : '') + '</div>' +
          '<h1 class="article__title">' + esc(a.title) + '</h1>' +
          (hasBody && !ownBody ? '' : (a.excerpt ? '<p class="article__dek">' + esc(a.excerpt) + '</p>' : '')) +
          '<div class="article__byline"><div class="byline"><span class="byline__avatar" aria-hidden="true">' + esc(U.initials(a.author || a.source)) + '</span>' +
            '<span class="byline__text">' + (a.author ? '<b>' + esc(a.author) + '</b> <span>for ' + esc(a.source) + '</span>' : '<b>' + esc(a.source) + '</b>') +
            '<br><span><time datetime="' + esc(a.published_at) + '">' + esc(U.formatDate(a.published_at, { weekday: 'short' })) + ' MYT</time>' +
            (a.updated_at && Math.abs(new Date(a.updated_at) - new Date(a.published_at)) > 300000 ? ' · Updated ' + esc(U.formatDate(a.updated_at)) : '') + '</span></span></div>' +
            shareHtml(url, a.title) + '</div>' +
        '</header>' +
        '<figure class="article__figure"><div class="card__media">' + T.img(a, { eager: true }) + '</div>' +
          '<figcaption>' + (a.demo ? 'Generated illustration for demonstration.' : 'Image: ' + esc(a.source)) + '</figcaption></figure>' +
        bodyHtml +
        '<section class="attribution" aria-labelledby="attr-h">' +
          '<h2 id="attr-h">' + (original ? 'NEWSHUB.MY original reporting' : 'This is a preview of a story by ' + esc(a.source)) + '</h2>' +
          '<p>' + (a.demo ? 'This is demonstration content used while the news API is not connected. It is not a real news story.'
            : original ? 'This article was reported and edited by the NEWSHUB.MY newsroom.'
            : 'NEWSHUB.MY shows the headline and ' + (hasBody ? 'the opening paragraphs' : 'a short excerpt') + ' with attribution. The full story, its reporting and all rights belong to ' + esc(a.source) + '. Please read it on the publisher’s website.') + '</p>' +
          '<dl><dt>Publisher</dt><dd>' + esc(a.source) + '</dd>' +
          (a.author ? '<dt>Author</dt><dd>' + esc(a.author) + '</dd>' : '') +
          '<dt>Published</dt><dd>' + esc(U.formatDate(a.published_at)) + ' MYT</dd>' +
          '<dt>Language</dt><dd>' + esc({ en: 'English', ms: 'Bahasa Melayu', zh: '中文' }[a.language] || a.language) + '</dd>' +
          (readHref ? '<dt>Original URL</dt><dd><a href="' + esc(readHref) + '" target="_blank" rel="noopener">' + esc(readHref) + '</a></dd>' : '') + '</dl>' +
        '</section>' +
        '<div class="article__cta">' +
          (readHref && !hasBody ? '<a class="btn btn--red" href="' + esc(readHref) + '" target="_blank" rel="noopener">Read Full Article at ' + esc(a.source) + ' ↗</a>' : '') +
          '<a class="btn btn--ghost" href="category.html?c=' + esc(a.category) + '">More ' + esc(catTitle) + '</a></div>' +
        '<div class="article__tools"><span>Spotted an error?</span><button type="button" data-report="correction">Request a correction</button><button type="button" data-report="report">Report this content</button>' +
          (!original ? '<button type="button" data-report="takedown">Publisher takedown request</button>' : '') + '</div>' +
        '<section class="related" aria-labelledby="rel-h"><div class="section-head"><h2 class="section-title" id="rel-h">Related News</h2>' +
          '<a class="pill-link" href="category.html?c=' + esc(a.category) + '"><span data-i18n="seeMore">' + esc(NH.t('seeMore')) + '</span><span class="pill-link__icon">' + ARROW + '</span></a></div>' +
          '<div class="related__grid">' + (r.related.length ? r.related.slice(0, 6).map(T.vcard).join('') : '<p class="empty-note">No related stories yet.</p>') + '</div></section>';

      NH.seo.set({
        title: a.title + ' — ' + a.source + ' | NEWSHUB.MY',
        description: a.excerpt,
        image: a.image,
        type: 'article',
        // Aggregated previews point search engines to the original and are not indexed as our own reporting.
        canonical: original ? url : (readHref || url),
        robots: original ? 'index, follow' : 'noindex, follow',
        path: '/article.html?id=' + a.id,
      });
      NH.seo.breadcrumbs([{ name: 'Home', url: '/' }, { name: catTitle, url: '/category.html?c=' + a.category }, { name: a.title, url: '/article.html?id=' + a.id }]);
      if (original) NH.seo.newsArticle(a, url);

      bindShare(root, url, a.title);
      bindReport(a);
      NH.api.view(a.id);
      NH.reveal(root);
    }).catch(function (err) {
      if (err.status === 404) showMissing();
      else root.innerHTML = T.error('We could not load this story right now.');
    });
    NH.widgets.all();
  };

  function shareHtml(url, title) {
    var u = encodeURIComponent(url), t = encodeURIComponent(title);
    var I = NH.ICONS;
    var wa = '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.8 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1a17 17 0 0 1-1.8-.7 13.6 13.6 0 0 1-5.2-4.6c-.4-.5-1-1.5-1-2.8 0-1.3.7-2 1-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.4.6c-.2.2-.3.4-.1.7.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.1.1.7-.1 1.4z"/>';
    var li = '<path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4v11H3v-11zm6.5 0h3.8v1.5h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6v5.5h-4v-4.9c0-1.2 0-2.7-1.6-2.7-1.7 0-2 1.3-2 2.6v5H9.5v-11z"/>';
    var link = '<path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0zM8.5 19.6a4.6 4.6 0 0 1-3.2-7.8l2.1-2.1a1 1 0 1 1 1.4 1.4l-2.1 2.1a2.6 2.6 0 0 0 3.7 3.7l2.1-2.1a1 1 0 0 1 1.4 1.4l-2.1 2.1a4.6 4.6 0 0 1-3.3 1.3zm8.5-5.9a1 1 0 0 1-.7-1.7l2.1-2.1a2.6 2.6 0 0 0-3.7-3.7l-2.1 2.1a1 1 0 0 1-1.4-1.4l2.1-2.1a4.6 4.6 0 0 1 6.5 6.5l-2.1 2.1a1 1 0 0 1-.7.3z"/>';
    function a(href, label, path) { return '<a href="' + href + '" target="_blank" rel="noopener" aria-label="Share on ' + label + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg></a>'; }
    return '<div class="share">' +
      a('https://wa.me/?text=' + t + '%20' + u, 'WhatsApp', wa) +
      a('https://www.facebook.com/sharer/sharer.php?u=' + u, 'Facebook', I.facebook) +
      a('https://twitter.com/intent/tweet?url=' + u + '&text=' + t, 'X', I.x) +
      a('https://t.me/share/url?url=' + u + '&text=' + t, 'Telegram', I.telegram) +
      a('https://www.linkedin.com/sharing/share-offsite/?url=' + u, 'LinkedIn', li) +
      '<button type="button" data-copy aria-label="Copy link"><svg viewBox="0 0 24 24" aria-hidden="true">' + link + '</svg></button>' +
      (navigator.share ? '<button type="button" data-native-share aria-label="More sharing options"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z"/></svg></button>' : '') +
      '</div>';
  }

  function bindShare(root, url, title) {
    var copy = U.qs('[data-copy]', root);
    if (copy) copy.addEventListener('click', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { NH.toast('Link copied'); }, function () { prompt('Copy this link:', url); });
    });
    var ns = U.qs('[data-native-share]', root);
    if (ns) ns.addEventListener('click', function () { navigator.share({ title: title, url: url }).catch(function () {}); });
  }

  function bindReport(a) {
    var dlg = U.qs('#report-dialog');
    if (!dlg) return;
    var form = U.qs('form', dlg), typeSel = U.qs('[name="type"]', form), head = U.qs('[data-report-title]', dlg);
    U.qsa('[data-report]').forEach(function (b) {
      b.addEventListener('click', function () {
        typeSel.value = b.dataset.report;
        head.textContent = { correction: 'Request a correction', report: 'Report this content', takedown: 'Publisher takedown request' }[b.dataset.report];
        U.qs('.form-msg', form).textContent = '';
        if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
      });
    });
    U.qsa('[data-close-dialog]', dlg).forEach(function (b) { b.addEventListener('click', function () { dlg.close(); }); });
    if (!form._bound) {
      form._bound = true;
      NH.bindForm(form, function (fd) {
        return { path: '/reports', body: { type: fd.get('type'), article_id: a.demo ? null : a.id, name: fd.get('name'), email: fd.get('email'), message: fd.get('message'), website: fd.get('website') } };
      });
    }
  }

  /* ============================================================ SEO helpers */
  NH.seo = {
    meta: function (attr, key, val) {
      if (!val) return;
      var el = U.qs('meta[' + attr + '="' + key + '"]');
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
      el.setAttribute('content', val);
    },
    set: function (o) {
      if (o.title) document.title = o.title;
      var site = NH.config.siteUrl;
      var canonical = o.canonical || (o.path ? site + o.path : null);
      if (canonical) {
        var link = U.qs('link[rel="canonical"]');
        if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
        link.href = canonical;
      }
      this.meta('name', 'description', o.description && o.description.slice(0, 300));
      this.meta('name', 'robots', o.robots);
      this.meta('property', 'og:title', o.title);
      this.meta('property', 'og:description', o.description);
      this.meta('property', 'og:type', o.type || 'website');
      this.meta('property', 'og:url', o.path ? site + o.path : null);
      this.meta('property', 'og:image', o.image && U.safeUrl(o.image) && o.image.indexOf('data:') !== 0 ? o.image : null);
      this.meta('name', 'twitter:title', o.title);
      this.meta('name', 'twitter:description', o.description);
    },
    jsonld: function (id, data) {
      var el = document.getElementById(id);
      if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = id; document.head.appendChild(el); }
      el.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
    },
    breadcrumbs: function (items) {
      var site = NH.config.siteUrl;
      this.jsonld('ld-breadcrumbs', {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: items.map(function (it, i) { return { '@type': 'ListItem', position: i + 1, name: it.name, item: site + it.url }; }),
      });
    },
    newsArticle: function (a, url) {
      this.jsonld('ld-article', {
        '@context': 'https://schema.org', '@type': 'NewsArticle', headline: a.title, description: a.excerpt,
        image: a.image ? [a.image] : undefined, datePublished: a.published_at, dateModified: a.updated_at || a.published_at,
        author: a.author ? [{ '@type': 'Person', name: a.author }] : undefined, mainEntityOfPage: url,
        publisher: { '@type': 'Organization', name: 'NEWSHUB.MY', logo: { '@type': 'ImageObject', url: NH.config.siteUrl + '/favicon.svg' } },
      });
    },
  };
})();
