/* NEWSHUB.MY — restrained motion: reveal-on-scroll, page transitions, carousel, back-to-top, reading progress.
 * Plain CSS/JS (no GSAP needed for this level of motion). Everything respects prefers-reduced-motion. */
(function () {
  'use strict';
  var NH = window.NH;
  var U = NH.util;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var io = null;

  function observe(root) {
    var els = U.qsa('.reveal:not(.is-in)', root || document);
    if (reduced || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('is-in'); }); return; }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    }
    els.forEach(function (e) { io.observe(e); });
  }

  function pageTransitions() {
    if (reduced) return;
    document.body.classList.add('page-enter');
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank' || a.hasAttribute('download')) return;
      var url;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search && url.hash)) return;
      e.preventDefault();
      document.body.classList.add('page-leave');
      setTimeout(function () { location.href = url.href; }, 160);
    });
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) document.body.classList.remove('page-leave'); });
  }

  function backToTop() {
    var b = U.qs('.back-to-top');
    if (!b) return;
    var on = false;
    window.addEventListener('scroll', function () {
      var v = window.scrollY > 900;
      if (v !== on) { on = v; b.classList.toggle('is-visible', v); }
    }, { passive: true });
    b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); U.qs('#main') && U.qs('#main').focus({ preventScroll: true }); });
  }

  function readingProgress() {
    var bar = U.qs('.reading-progress');
    var target = U.qs('[data-article]');
    if (!bar || !target) return;
    function update() {
      var r = target.getBoundingClientRect();
      var total = r.height - window.innerHeight * 0.6;
      var p = Math.min(1, Math.max(0, -r.top / (total > 0 ? total : 1)));
      bar.style.transform = 'scaleX(' + p.toFixed(3) + ')';
      bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    }
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  NH.carousel = function (root) {
    if (!root) return;
    var track = U.qs('.carousel', root);
    var prev = U.qs('[data-prev]', root), next = U.qs('[data-next]', root);
    if (!track || !prev || !next) return;
    function step() { var c = track.firstElementChild; return c ? c.getBoundingClientRect().width + 22 : 400; }
    function sync() {
      prev.disabled = track.scrollLeft < 8;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
    }
    if (!root._bound) {
      root._bound = true;
      prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: reduced ? 'auto' : 'smooth' }); });
      next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: reduced ? 'auto' : 'smooth' }); });
      track.addEventListener('scroll', U.debounce(sync, 60), { passive: true });
      window.addEventListener('resize', U.debounce(sync, 120));
    }
    sync();
  };

  NH.animations = {
    observe: observe,
    init: function () {
      observe();
      pageTransitions();
      backToTop();
      readingProgress();
    },
  };
})();
