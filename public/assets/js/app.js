/* NEWSHUB.MY — shared site behaviour: clock, language, theme, navigation, forms. */
(function () {
  'use strict';
  var NH = window.NH;
  var U = NH.util;

  /* ------------------------------------------------------------- i18n */
  var I18N = {
    en: {
      home: 'Home', latest: 'Latest', malaysia: 'Malaysia', cybercrime: 'Cybercrime', technology: 'Technology', gadgets: 'Gadgets',
      telco: 'Telco', digitalSecurity: 'Digital Security', business: 'Business', trending: 'Trending',
      edition: 'Malaysia Edition', tagline: 'The Hub of Local News',
      heroTitle: 'Find News That Meets Your Needs', heroSub: 'Malaysian news, technology, telco and cybersecurity updates from trusted local publishers — in one place.',
      searchPlaceholder: 'Search any news that suits you', searchBtn: 'Search News',
      inTheLoop: 'In the Loop', breaking: 'Breaking News', latestNews: 'Latest News', popular: 'Popular Stories', topStories: 'Top Stories',
      highlight: 'Highlight', seeMore: 'See more news', allLatest: 'All Latest', loadMore: 'Load more stories', viewAll: 'View all',
      trendingNow: 'Trending Now', cyberAlerts: 'Cybersecurity Alerts', popularCats: 'Popular Categories', sourcesDir: 'News Sources',
      newsletter: 'Newsletter', newsletterText: 'The day’s most important Malaysian tech and local headlines, every morning.',
      emailPlaceholder: 'Your email address', subscribe: 'Subscribe', joinNewsletter: 'Join Newsletter',
      ctaTitle: 'Find News That Meets Your Needs', ctaText: 'Get a short daily briefing of the stories Malaysians are reading — with links to every original publisher.',
      advert: 'Advertisement', mostRead: 'Most read · last 48 hours', mostRecent: 'Most recent', newStories: 'new stories — show',
      demoBanner: 'Preview mode: the news API is not connected, so labelled demonstration cards are shown. No real news is displayed.',
    },
    ms: {
      home: 'Utama', latest: 'Terkini', malaysia: 'Malaysia', cybercrime: 'Jenayah Siber', technology: 'Teknologi', gadgets: 'Gajet',
      telco: 'Telco', digitalSecurity: 'Keselamatan Digital', business: 'Perniagaan', trending: 'Sohor Kini',
      edition: 'Edisi Malaysia', tagline: 'Hab Berita Tempatan',
      heroTitle: 'Cari Berita Yang Memenuhi Keperluan Anda', heroSub: 'Berita Malaysia, teknologi, telekomunikasi dan keselamatan siber daripada penerbit tempatan — di satu tempat.',
      searchPlaceholder: 'Cari berita yang sesuai untuk anda', searchBtn: 'Cari Berita',
      inTheLoop: 'Ikuti Perkembangan', breaking: 'Berita Tergempar', latestNews: 'Berita Terkini', popular: 'Cerita Popular', topStories: 'Cerita Utama',
      highlight: 'Sorotan', seeMore: 'Lihat lagi berita', allLatest: 'Semua Terkini', loadMore: 'Muat lagi berita', viewAll: 'Lihat semua',
      trendingNow: 'Sohor Kini', cyberAlerts: 'Amaran Keselamatan Siber', popularCats: 'Kategori Popular', sourcesDir: 'Sumber Berita',
      newsletter: 'Surat Berita', newsletterText: 'Tajuk utama teknologi dan tempatan Malaysia yang paling penting, setiap pagi.',
      emailPlaceholder: 'Alamat e-mel anda', subscribe: 'Langgan', joinNewsletter: 'Sertai Surat Berita',
      ctaTitle: 'Cari Berita Yang Memenuhi Keperluan Anda', ctaText: 'Dapatkan ringkasan harian berita yang dibaca rakyat Malaysia — dengan pautan ke setiap penerbit asal.',
      advert: 'Iklan', mostRead: 'Paling dibaca · 48 jam lalu', mostRecent: 'Paling baharu', newStories: 'berita baharu — papar',
      demoBanner: 'Mod pratonton: API berita tidak disambungkan, jadi kad demonstrasi berlabel dipaparkan. Tiada berita sebenar dipaparkan.',
    },
    zh: {
      home: '首页', latest: '最新', malaysia: '马来西亚', cybercrime: '网络犯罪', technology: '科技', gadgets: '数码',
      telco: '电信', digitalSecurity: '数字安全', business: '商业', trending: '热门',
      edition: '马来西亚版', tagline: '本地新闻中心',
      heroTitle: '找到符合您需求的新闻', heroSub: '汇集马来西亚本地出版商的新闻、科技、电信与网络安全资讯。',
      searchPlaceholder: '搜索您感兴趣的新闻', searchBtn: '搜索新闻',
      inTheLoop: '最新动态', breaking: '突发新闻', latestNews: '最新新闻', popular: '热门报道', topStories: '头条报道',
      highlight: '焦点', seeMore: '查看更多', allLatest: '全部最新', loadMore: '加载更多', viewAll: '查看全部',
      trendingNow: '热门排行', cyberAlerts: '网络安全警报', popularCats: '热门分类', sourcesDir: '新闻来源',
      newsletter: '电子报', newsletterText: '每天早上为您送上最重要的马来西亚科技与本地新闻。',
      emailPlaceholder: '您的电邮地址', subscribe: '订阅', joinNewsletter: '订阅电子报',
      ctaTitle: '找到符合您需求的新闻', ctaText: '每日简报，附上每篇原始出版商的链接。',
      advert: '广告', mostRead: '最多阅读 · 过去48小时', mostRecent: '最新发布', newStories: '条新新闻 — 显示',
      demoBanner: '预览模式：新闻 API 未连接，因此显示的是带标签的演示卡片，并非真实新闻。',
    },
  };
  NH.t = function (key) { var l = U.lang(); return (I18N[l] && I18N[l][key]) || I18N.en[key] || key; };

  function applyLanguage(lang) {
    if (!I18N[lang]) lang = 'en';
    var html = document.documentElement;
    html.setAttribute('data-ui-lang', lang);
    html.setAttribute('lang', { en: 'en-MY', ms: 'ms-MY', zh: 'zh-Hans-MY' }[lang]);
    U.qsa('[data-i18n]').forEach(function (el) { el.textContent = NH.t(el.getAttribute('data-i18n')); });
    U.qsa('[data-i18n-placeholder]').forEach(function (el) { el.setAttribute('placeholder', NH.t(el.getAttribute('data-i18n-placeholder'))); });
    U.qsa('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', NH.t(el.getAttribute('data-i18n-aria'))); });
    U.qsa('.lang-switch button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === lang)); });
    U.store.set('nh-lang', lang);
    document.dispatchEvent(new CustomEvent('nh:lang', { detail: lang }));
  }

  function initLanguage() {
    var fromUrl = new URLSearchParams(location.search).get('lang');
    var lang = fromUrl || U.store.get('nh-lang', null);
    if (!lang) {
      var nav = (navigator.language || 'en').toLowerCase();
      lang = nav.indexOf('zh') === 0 ? 'zh' : (nav.indexOf('ms') === 0 || nav.indexOf('id') === 0) ? 'ms' : 'en';
    }
    U.qsa('.lang-switch button').forEach(function (b) {
      b.addEventListener('click', function () { applyLanguage(b.dataset.lang); });
    });
    applyLanguage(lang);
  }

  /* ------------------------------------------------------------- clock */
  function initClock() {
    var el = U.qs('[data-clock]');
    if (!el) return;
    function tick() {
      var now = new Date();
      try {
        el.textContent = new Intl.DateTimeFormat(U.locale(), {
          timeZone: 'Asia/Kuala_Lumpur', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
        }).format(now) + ' MYT';
      } catch (e) { el.textContent = now.toUTCString(); }
      el.setAttribute('datetime', now.toISOString());
    }
    tick();
    setInterval(tick, 30000);
    document.addEventListener('nh:lang', tick);
  }

  /* ------------------------------------------------------------- theme */
  function initTheme() {
    U.qsa('.theme-toggle').forEach(function (btn) {
      function sync() {
        var dark = document.documentElement.getAttribute('data-theme') === 'dark';
        btn.setAttribute('aria-pressed', String(dark));
        btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      }
      sync();
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        U.store.set('nh-theme', next);
        U.qsa('.theme-toggle').forEach(function (b) { b.setAttribute('aria-pressed', String(next === 'dark')); });
        sync();
      });
    });
  }

  /* ------------------------------------------------------------- navigation */
  function initNav() {
    var page = document.body.dataset.nav;
    U.qsa('[data-nav-key]').forEach(function (a) {
      if (a.dataset.navKey === page) a.setAttribute('aria-current', 'page');
    });
    var nav = U.qs('.mainnav');
    if (nav && 'IntersectionObserver' in window) {
      var sentinel = document.createElement('div');
      sentinel.style.height = '1px';
      nav.parentNode.insertBefore(sentinel, nav);
      new IntersectionObserver(function (e) { nav.classList.toggle('is-stuck', !e[0].isIntersecting); }).observe(sentinel);
    }
    // keep the active item visible in the horizontally scrollable mobile nav
    var active = U.qs('.mainnav [aria-current="page"]');
    if (active && active.scrollIntoView && window.innerWidth < 860) active.scrollIntoView({ inline: 'center', block: 'nearest' });

    // drawer
    var drawer = U.qs('.drawer');
    if (!drawer) return;
    var lastFocus;
    function open() {
      lastFocus = document.activeElement;
      drawer.hidden = false;
      requestAnimationFrame(function () { drawer.classList.add('is-open'); });
      document.body.style.overflow = 'hidden';
      var first = U.qs('button, a', drawer.querySelector('.drawer__panel'));
      if (first) first.focus();
    }
    function close() {
      drawer.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(function () { drawer.hidden = true; }, 280);
      if (lastFocus) lastFocus.focus();
    }
    U.qsa('[data-open-drawer]').forEach(function (b) { b.addEventListener('click', open); });
    U.qsa('[data-close-drawer]', drawer).forEach(function (b) { b.addEventListener('click', close); });
    drawer.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }

  /* ------------------------------------------------------------- social */
  var ICONS = {
    facebook: '<path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.5 1.6-1.5h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.4V14h2.8v8h3.3z"/>',
    instagram: '<path d="M12 7.3A4.7 4.7 0 1 0 12 16.7 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm6-7.9a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0zM21.9 8c-.1-1.5-.4-2.8-1.5-3.9S17.9 2.6 16.4 2.6C14.8 2.5 9.2 2.5 7.6 2.6 6.1 2.6 4.8 3 3.7 4.1S2.2 6.5 2.1 8c-.1 1.6-.1 6.4 0 8 .1 1.5.4 2.8 1.5 3.9s2.4 1.5 3.9 1.5c1.6.1 7.2.1 8.8 0 1.5-.1 2.8-.4 3.9-1.5s1.5-2.4 1.5-3.9c.1-1.6.1-6.4 0-8zm-2.1 9.9a3.1 3.1 0 0 1-1.8 1.8c-1.2.5-4.1.4-5.4.4s-4.3.1-5.4-.4a3.1 3.1 0 0 1-1.8-1.8c-.5-1.2-.4-4.1-.4-5.4s-.1-4.3.4-5.4a3.1 3.1 0 0 1 1.8-1.8c1.2-.5 4.1-.4 5.4-.4s4.3-.1 5.4.4a3.1 3.1 0 0 1 1.8 1.8c.5 1.2.4 4.1.4 5.4s.1 4.3-.4 5.4z"/>',
    x: '<path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.9 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.5l11.2 14.5z"/>',
    youtube: '<path d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.8 15V9l5.8 3-5.8 3z"/>',
    tiktok: '<path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.7a5.8 5.8 0 1 0 5 5.7V9.2a7.4 7.4 0 0 0 4.3 1.4V7.5a4.3 4.3 0 0 1-3.3-1.7z"/>',
    telegram: '<path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2 1.8 11.7c-1-.3-1-1 .2-1.5L20.6 3c.9-.3 1.6.2 1.3 1.3z"/>',
    rss: '<path d="M5 3a16 16 0 0 1 16 16h-3A13 13 0 0 0 5 6V3zm0 6a10 10 0 0 1 10 10h-3a7 7 0 0 0-7-7V9zm2 6.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z"/>',
  };
  NH.ICONS = ICONS;
  NH.renderSocial = initSocial;
  function initSocial() {
    U.qsa('[data-social]').forEach(function (wrap) {
      var html = '';
      Object.keys(NH.config.social).forEach(function (k) {
        var url = U.safeUrl(NH.config.social[k]);
        if (!url) return;
        html += '<a href="' + U.esc(url) + '" target="_blank" rel="noopener me" aria-label="NEWSHUB.MY on ' + k + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + '</svg></a>';
      });
      html += '<a href="/rss.xml" aria-label="RSS feed"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS.rss + '</svg></a>';
      wrap.innerHTML = html;
    });
  }

  /* ------------------------------------------------------------- toast */
  var toastEl;
  NH.toast = function (msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('is-visible'); }, 2600);
  };

  /* ------------------------------------------------------------- forms */
  NH.bindForm = function (form, build, onOk) {
    var msg = U.qs('.form-msg', form);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var btn = U.qs('[type="submit"]', form);
      var payload = build(new FormData(form));
      if (btn) btn.disabled = true;
      if (msg) { msg.className = 'form-msg'; msg.textContent = '…'; }
      NH.api.post(payload.path, payload.body).then(function (res) {
        if (msg) { msg.className = 'form-msg is-ok'; msg.textContent = res.message || 'Thank you.'; }
        form.reset();
        if (onOk) onOk(res);
      }).catch(function (err) {
        if (msg) { msg.className = 'form-msg is-err'; msg.textContent = err.message || 'Something went wrong. Please try again.'; }
      }).then(function () { if (btn) btn.disabled = false; });
    });
  };

  function initNewsletter() {
    U.qsa('form[data-newsletter]').forEach(function (form) {
      NH.bindForm(form, function (fd) {
        return { path: '/newsletter', body: { email: fd.get('email'), website: fd.get('website'), language: U.lang() } };
      });
    });
  }


  /* Content removal requests are stored as "takedown" reports; the extra fields go into the message. */
  function articleIdFrom(url) {
    try { var id = new URL(url, location.origin).searchParams.get('id'); return id && /^[a-z0-9-]{3,40}$/.test(id) ? id : null; }
    catch (e) { return null; }
  }
  function initRemovalForm(form) {
    var urlInput = U.qs('[name="url"]', form);
    var preset = new URLSearchParams(location.search).get('id');
    if (urlInput && preset && articleIdFrom('?id=' + preset)) urlInput.value = location.origin + '/article.html?id=' + encodeURIComponent(preset);
    NH.bindForm(form, function (fd) {
      var lines = [
        'CONTENT REMOVAL REQUEST',
        'Reason: ' + fd.get('reason'),
        'Requester: ' + fd.get('role'),
        fd.get('organisation') ? 'Organisation: ' + fd.get('organisation') : null,
        'Content: ' + fd.get('url'),
        fd.get('original') ? 'Original work: ' + fd.get('original') : null,
        'Details: ' + fd.get('message'),
        'Declaration confirmed: yes'
      ].filter(function (l) { return l !== null; });
      return { path: '/reports', body: { type: 'takedown', article_id: articleIdFrom(fd.get('url')), name: fd.get('name'), email: fd.get('email'), message: lines.join(' | '), website: fd.get('website') } };
    });
  }

  /* ------------------------------------------------------------- boot */
  function boot() {
    initLanguage();
    initClock();
    initTheme();
    initNav();
    initSocial();
    initNewsletter();
    U.qsa('form[data-contact-form]').forEach(function (form) {
      NH.bindForm(form, function (fd) {
        return { path: '/reports', body: { type: 'contact', name: fd.get('name'), email: fd.get('email'), message: fd.get('message'), website: fd.get('website') } };
      });
    });
    U.qsa('form[data-removal-form]').forEach(initRemovalForm);
    U.qsa('[data-year]').forEach(function (el) { el.textContent = String(new Date().getFullYear()); });
    var page = document.body.dataset.page;
    if (NH.pages && NH.pages[page]) NH.pages[page]();
    if (NH.search) NH.search.init();
    if (NH.animations) NH.animations.init();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
