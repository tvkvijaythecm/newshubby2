/* NEWSHUB.MY admin panel.
 * Talks directly to Supabase: Auth for sign-in, PostgREST for data, Storage for images.
 * Every write is checked server-side by Row Level Security (only allow-listed, confirmed admins). */
(function () {
  'use strict';
  var NH = window.NH;
  var U = NH.util;
  var esc = U.esc;

  var SB = {
    url: 'https://hrvdkqzeynfmkclhhkuh.supabase.co',
    key: 'sb_publishable_0uD0fO_3-5PrrXM-YJ3n1g_1yjjLNOp',
  };
  var SESSION_KEY = 'nh-admin-session';
  var CATEGORIES = [
    ['malaysia', 'Malaysia'], ['cybercrime', 'Cybercrime & Scams'], ['technology', 'Technology'], ['gadgets', 'Gadgets & Reviews'],
    ['telco', 'Telecommunications'], ['digital-security', 'Digital Security'], ['ai', 'Artificial Intelligence'], ['business', 'Business & Digital Economy'],
  ];
  var SLOTS = {
    header: { name: 'Header banner', size: '234 × 60', where: 'Next to the logo (desktop only)', w: 234, h: 60 },
    leader: { name: 'Leaderboard', size: '970 × 90', where: 'Full-width strip under the homepage hero. Optional mobile image: 320 × 50', w: 970, h: 90 },
    box: { name: 'Box / sidebar', size: '300 × 250', where: 'Sidebars and the news column', w: 300, h: 250 },
  };

  /* ================================================================ helpers */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function toast(msg, bad) {
    var t = $('.adm-toast');
    t.textContent = msg; t.hidden = false; t.classList.toggle('is-bad', !!bad);
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 3200);
  }
  function fmtDate(iso) {
    if (!iso) return '';
    try { return new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch (e) { return iso; }
  }
  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso); var off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
  }
  function fromLocalInput(v) { return v ? new Date(v).toISOString() : null; }
  function num(n) { return new Intl.NumberFormat('en-MY').format(n || 0); }
  function setBusy(btn, busy, label) {
    if (!btn) return;
    if (busy) { btn._label = btn.textContent; btn.disabled = true; btn.textContent = label || 'Saving…'; }
    else { btn.disabled = false; if (btn._label) btn.textContent = btn._label; }
  }
  function friendly(err) {
    var m = (err && (err.message || err.msg || err.error_description)) || String(err);
    if (/Database error saving new user|restricted to NEWSHUB/i.test(m)) return 'This email is not on the NEWSHUB.MY admin list.';
    if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
    if (/Email not confirmed/i.test(m)) return 'Please confirm your email first — check your inbox for the link from Supabase.';
    if (/row-level security|permission denied|42501/i.test(m)) return 'You do not have permission to do that.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Network error — check your connection and try again.';
    return m;
  }

  /* ================================================================ Supabase client */
  var session = store(SESSION_KEY);

  function saveSession(s) {
    if (s && s.access_token) {
      session = {
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
        user: s.user || (session && session.user) || null,
      };
    } else session = null;
    store(SESSION_KEY, session);
  }

  function authCall(path, body, method, token) {
    var headers = { apikey: SB.key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(SB.url + '/auth/v1/' + path, { method: method || 'POST', headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { /* not json */ }
          if (!r.ok) throw new Error(j.msg || j.message || j.error_description || j.error || ('Request failed (' + r.status + ')'));
          return j;
        });
      });
  }

  var refreshing = null;
  function token() {
    if (!session) return Promise.reject(new Error('Not signed in'));
    if (session.expires_at - 60 > Date.now() / 1000) return Promise.resolve(session.access_token);
    if (!refreshing) {
      refreshing = authCall('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
        .then(function (s) { saveSession(s); return s.access_token; })
        .catch(function (e) { saveSession(null); showAuth('signin', 'Your session expired. Please sign in again.'); throw e; })
        .finally(function () { refreshing = null; });
    }
    return refreshing;
  }

  function db(path, opts) {
    opts = opts || {};
    return token().then(function (t) {
      var headers = { apikey: SB.key, Authorization: 'Bearer ' + t, Accept: 'application/json' };
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      headers.Prefer = opts.prefer || 'return=representation';
      return fetch(SB.url + '/rest/v1/' + path, { method: opts.method || 'GET', headers: headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* empty */ }
        if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }

  function upload(file, folder) {
    var ext = (file.name && file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png';
    var path = folder + '/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    return token().then(function (t) {
      return fetch(SB.url + '/storage/v1/object/media/' + path, {
        method: 'POST',
        headers: { apikey: SB.key, Authorization: 'Bearer ' + t, 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true', 'cache-control': 'max-age=31536000' },
        body: file,
      });
    }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || j.error || 'Upload failed (' + r.status + ')'); });
      return SB.url + '/storage/v1/object/public/media/' + path;
    });
  }

  function checkImage(file, maxMb) {
    if (!file) return 'Choose an image file.';
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) return 'Use a PNG, JPG, WebP, GIF or SVG image.';
    if (file.size > (maxMb || 5) * 1024 * 1024) return 'Image is larger than ' + (maxMb || 5) + ' MB.';
    return '';
  }

  /* ================================================================ auth screens */
  var redirectTo = location.origin + '/admin/';
  var me = null; // admin_users row

  function showAuth(mode, message) {
    $('[data-view="app"]').hidden = true;
    $('[data-view="auth"]').hidden = false;
    $$('[data-auth]').forEach(function (f) { f.hidden = f.dataset.auth !== mode; });
    var form = $('[data-auth="' + mode + '"]');
    var msg = $('.form-msg', form);
    msg.className = 'form-msg' + (message ? ' is-err' : ''); msg.textContent = message || '';
    var first = $('input', form); if (first) setTimeout(function () { first.focus(); }, 30);
  }

  function formMsg(form, text, ok) {
    var m = $('.form-msg', form);
    m.className = 'form-msg ' + (ok ? 'is-ok' : 'is-err');
    m.textContent = text;
  }

  function bindAuth() {
    $$('[data-auth-go]').forEach(function (b) { b.addEventListener('click', function () { showAuth(b.dataset.authGo); }); });

    $('[data-auth="signin"]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
      var btn = $('button[type="submit"]', f); setBusy(btn, true, 'Signing in…');
      authCall('token?grant_type=password', { email: f.email.value.trim().toLowerCase(), password: f.password.value })
        .then(function (s) { saveSession(s); f.reset(); return enter(); })
        .catch(function (err) { if (!err || !err.handled) formMsg(f, friendly(err)); })
        .finally(function () { setBusy(btn, false); });
    });

    $('[data-auth="signup"]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
      var btn = $('button[type="submit"]', f); setBusy(btn, true, 'Creating…');
      authCall('signup?redirect_to=' + encodeURIComponent(redirectTo), { email: f.email.value.trim().toLowerCase(), password: f.password.value })
        .then(function (r) {
          if (r && r.access_token) { saveSession(r); return enter(); }
          formMsg(f, 'Check your inbox and click the confirmation link, then come back here and sign in.', true);
        })
        .catch(function (err) { formMsg(f, friendly(err)); })
        .finally(function () { setBusy(btn, false); });
    });

    $('[data-auth="reset"]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
      var btn = $('button[type="submit"]', f); setBusy(btn, true, 'Sending…');
      authCall('recover?redirect_to=' + encodeURIComponent(redirectTo), { email: f.email.value.trim().toLowerCase() })
        .then(function () { formMsg(f, 'If that email is an admin account, a reset link is on its way.', true); })
        .catch(function (err) { formMsg(f, friendly(err)); })
        .finally(function () { setBusy(btn, false); });
    });

    $('[data-auth="newpass"]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
      var btn = $('button[type="submit"]', f); setBusy(btn, true);
      token().then(function (t) { return authCall('user', { password: f.password.value, data: { must_change_password: false } }, 'PUT', t); })
        .then(function () { f.reset(); toast('Password updated'); if (!location.hash || location.hash === '#') location.hash = '#dashboard'; return enter(); })
        .catch(function (err) { if (!err || !err.handled) formMsg(f, friendly(err)); })
        .finally(function () { setBusy(btn, false); });
    });
  }

  /** Links from Supabase emails arrive as /admin/#access_token=…&type=signup|recovery (or #error=…). */
  function consumeHash() {
    var h = location.hash.slice(1);
    if (!/access_token=|error=/.test(h)) return null;
    var p = new URLSearchParams(h);
    history.replaceState(null, '', location.pathname);
    if (p.get('error')) return { error: (p.get('error_description') || p.get('error')).replace(/\+/g, ' ') };
    saveSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600 });
    return { type: p.get('type') };
  }

  function signOut() {
    var t = session && session.access_token;
    saveSession(null); me = null;
    if (t) authCall('logout', null, 'POST', t).catch(function () {});
    showAuth('signin');
  }

  function enter() {
    return db('rpc/is_admin', { method: 'POST', body: {} }).then(function (ok) {
      if (ok !== true) { saveSession(null); showAuth('signin', 'This account is not a NEWSHUB.MY administrator.'); return; }
      return authCall('user', null, 'GET', session.access_token).then(function (u) {
        session.user = u; store(SESSION_KEY, session);
        if (u.user_metadata && u.user_metadata.must_change_password) {
          showAuth('newpass');
          formMsg($('[data-auth="newpass"]'), 'Welcome! Please choose your own password to finish setting up your account.', true);
          throw { handled: true };
        }
        return db('admin_users?select=*&email=eq.' + encodeURIComponent(String(u.email).toLowerCase()));
      }).then(function (rows) {
        me = (rows && rows[0]) || { email: session.user.email, role: 'editor' };
        $('[data-view="auth"]').hidden = true;
        $('[data-view="app"]').hidden = false;
        renderChrome();
        route();
      });
    });
  }

  /* ================================================================ app chrome + routing */
  var SECTIONS = [
    { id: 'dashboard', label: 'Traffic', icon: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>', tab: true },
    { id: 'requests', label: 'Requests', icon: '<path d="M4 13h4l2 3h4l2-3h4"/><path d="M5.5 6.5 4 13v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5l-1.5-6.5A1 1 0 0 0 17.5 5h-11a1 1 0 0 0-1 .8z"/>' },
    { id: 'headlines', label: 'Headlines', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/>', tab: true },
    { id: 'ads', label: 'Ads', icon: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 15l2.5-6 2.5 6M7.8 13h3.4M15 9v6h1.5a2 2 0 0 0 0-6z"/>', tab: true },
    { id: 'pages', label: 'Pages', icon: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>', tab: true },
    { id: 'settings', label: 'Site settings', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' },
    { id: 'media', label: 'Media', icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>' },
    { id: 'icon', label: 'App icon', icon: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 15V9l6 6V9"/>' },
    { id: 'profile', label: 'My profile', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>' },
    { id: 'admins', label: 'Admins', icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>', owner: true },
  ];
  function svg(p) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>'; }

  function renderChrome() {
    var list = SECTIONS.filter(function (s) { return !s.owner || me.role === 'owner'; });
    $('[data-nav]').innerHTML = list.map(function (s) {
      return '<a class="side__item" href="#' + s.id + '" data-sec="' + s.id + '">' + svg(s.icon) + '<span>' + esc(s.label) + '</span></a>';
    }).join('');
    $('[data-tabbar]').innerHTML = list.filter(function (s) { return s.tab; }).map(function (s) {
      return '<a class="adm-tabbar__item" href="#' + s.id + '" data-sec="' + s.id + '">' + svg(s.icon) + '<span>' + esc(s.label) + '</span></a>';
    }).join('') + '<a class="adm-tabbar__item" href="#more" data-sec="more">' + svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>') + '<span>More</span></a>';
    var av = $('[data-avatar]');
    var name = me.display_name || me.email;
    av.innerHTML = me.avatar_url ? '<img src="' + esc(U.safeUrl(me.avatar_url)) + '" alt="">' : esc(U.initials ? U.initials(name) : name.slice(0, 2).toUpperCase());
    av.title = name;
    refreshRequestBadge();
  }

  /* Count of new requests, shown on Requests in the sidebar and the More list, and on More in the phone tab bar. */
  function refreshRequestBadge() {
    db('requests?select=id&status=eq.new&limit=100').then(function (rows) {
      var n = (rows || []).length;
      $$('[data-nav] [data-sec="requests"], [data-tabbar] [data-sec="more"], [data-outlet] .list-menu a[href="#requests"]').forEach(function (a) {
        var b = $('.nav-badge', a);
        if (!n) { if (b) a.removeChild(b); return; }
        if (!b) { b = document.createElement('b'); b.className = 'nav-badge'; a.appendChild(b); }
        b.textContent = n > 99 ? '99+' : String(n);
        b.setAttribute('aria-label', n + ' new');
      });
    }, function () { /* only a hint; the Requests view shows real errors */ });
  }

  var VIEWS = {};
  function route() {
    if (!me) return;
    var id = (location.hash.slice(1) || 'dashboard').split('/')[0];
    var sec = SECTIONS.filter(function (s) { return s.id === id; })[0];
    if (id === 'more') sec = { id: 'more', label: 'More' };
    if (!sec || (sec.owner && me.role !== 'owner')) { location.hash = '#dashboard'; return; }
    $('[data-title]').textContent = sec.label;
    document.title = sec.label + ' — NEWSHUB.MY Admin';
    $$('[data-sec]').forEach(function (a) {
      var on = a.dataset.sec === id || (a.dataset.sec === 'more' && !sec.tab && Boolean(a.closest('[data-tabbar]')));
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var out = $('[data-outlet]');
    out.innerHTML = '<div class="loading">Loading…</div>';
    window.scrollTo(0, 0);
    Promise.resolve(VIEWS[id](out)).catch(function (err) {
      out.innerHTML = '<div class="empty is-bad"><b>Could not load this section.</b><p>' + esc(friendly(err)) + '</p><button class="btn btn--ghost" type="button" data-retry>Try again</button></div>';
      $('[data-retry]', out).addEventListener('click', route);
    });
  }

  /* ================================================================ More (mobile) */
  VIEWS.more = function (out) {
    var list = SECTIONS.filter(function (s) { return !s.tab && (!s.owner || me.role === 'owner'); });
    out.innerHTML = '<div class="list-menu">' + list.map(function (s) {
      return '<a href="#' + s.id + '">' + svg(s.icon) + '<span>' + esc(s.label) + '</span><i aria-hidden="true">›</i></a>';
    }).join('') + '<a href="/" target="_blank" rel="noopener">' + svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>') + '<span>View site</span><i aria-hidden="true">↗</i></a>' +
      '<button type="button" data-signout>' + svg('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>') + '<span>Sign out</span></button></div>';
    $('[data-signout]', out).addEventListener('click', signOut);
    refreshRequestBadge();
  };

  /* ================================================================ Requests inbox */
  var REQ_TYPES = { takedown: ['Content removal', 'pill--red'], report: ['Content report', 'pill--red'], correction: ['Correction', 'pill--blue'], contact: ['Message', ''] };
  var REQ_STATUS = { 'new': ['New', 'pill--blue'], in_review: ['In review', ''], done: ['Done', 'pill--ok'] };
  var reqFilter = 'open';
  VIEWS.requests = function (out) {
    var q = 'requests?select=*&order=created_at.desc&limit=200';
    if (reqFilter === 'open') q += '&status=in.(new,in_review)';
    else if (reqFilter === 'done') q += '&status=eq.done';
    return db(q).then(function (rows) {
      rows = rows || [];
      var filters = [['open', 'Open'], ['done', 'Done'], ['all', 'All']];
      out.innerHTML =
        '<div class="toolbar"><p class="muted">Messages, corrections, reports and content removal requests sent from the site. Reply by email, then mark each one done.</p>' +
        '<div class="toolbar__actions"><div class="seg" role="group" aria-label="Show">' + filters.map(function (f) {
          return '<button type="button" data-filter="' + f[0] + '" aria-pressed="' + (f[0] === reqFilter) + '">' + f[1] + '</button>';
        }).join('') + '</div></div></div>' +
        (rows.length ? '<ul class="items">' + rows.map(requestItem).join('') + '</ul>'
          : '<div class="empty"><b>' + (reqFilter === 'open' ? 'No open requests' : 'No requests here') + '</b><p>New submissions from the site appear here.</p></div>');
      $$('[data-filter]', out).forEach(function (b) { b.addEventListener('click', function () { reqFilter = b.dataset.filter; route(); }); });
      $$('[data-req]', out).forEach(function (li) {
        var row = rows.filter(function (r) { return String(r.id) === li.dataset.req; })[0];
        li.addEventListener('click', function (e) {
          var act = e.target.closest('[data-act]'); if (!act) return;
          if (act.dataset.act === 'del') {
            confirmDo('Delete this request from ' + (row.name || row.email || 'an anonymous sender') + '? This cannot be undone.', function () { return db('requests?id=eq.' + row.id, { method: 'DELETE' }).then(refreshRequestBadge); }, 'Request deleted');
            return;
          }
          var next = act.dataset.act;
          if (!REQ_STATUS[next]) return;
          db('requests?id=eq.' + row.id, { method: 'PATCH', body: { status: next, updated_at: new Date().toISOString() } })
            .then(function () { toast('Marked ' + REQ_STATUS[next][0].toLowerCase()); refreshRequestBadge(); route(); }, function (er) { toast(friendly(er), true); });
        });
      });
      refreshRequestBadge();
    });
  };
  function requestItem(r) {
    var t = REQ_TYPES[r.type] || [r.type, ''], st = REQ_STATUS[r.status] || [r.status, ''];
    // Content removal requests arrive as "Label: value | Label: value"; show one field per line.
    var parts = String(r.message || '').split(' | ').filter(function (p) { return p !== 'CONTENT REMOVAL REQUEST'; });
    var body = parts.length > 1
      ? '<dl class="req__fields">' + parts.map(function (p) {
          var i = p.indexOf(': ');
          return i > 0 ? '<div><dt>' + esc(p.slice(0, i)) + '</dt><dd>' + linkify(p.slice(i + 2)) + '</dd></div>' : '<div><dd>' + esc(p) + '</dd></div>';
        }).join('') + '</dl>'
      : '<p class="req__msg">' + esc(r.message) + '</p>';
    var who = r.name || r.email || 'Anonymous';
    var reply = r.email ? '<a class="btn btn--red btn--sm" href="mailto:' + esc(r.email) + '?subject=' + encodeURIComponent('Re: your ' + t[0].toLowerCase() + ' to NEWSHUB.MY') + '">Reply by email</a>' : '';
    var story = r.article_id ? '<a class="btn btn--ghost btn--sm" href="/article.html?id=' + encodeURIComponent(r.article_id) + '" target="_blank" rel="noopener">Open story ↗</a>' : '';
    var moves = r.status === 'done' ? '<button type="button" class="btn btn--ghost btn--sm" data-act="in_review">Reopen</button>'
      : (r.status === 'new' ? '<button type="button" class="btn btn--ghost btn--sm" data-act="in_review">Mark in review</button>' : '') + '<button type="button" class="btn btn--ghost btn--sm" data-act="done">Mark done</button>';
    return '<li class="item req" data-req="' + r.id + '"><div class="item__body">' +
      '<div class="item__meta"><span class="pill ' + t[1] + '">' + esc(t[0]) + '</span><span class="pill ' + st[1] + '">' + esc(st[0]) + '</span></div>' +
      '<b class="item__title">' + esc(who) + '</b>' +
      '<small class="muted">' + esc(fmtDate(r.created_at)) + (r.email && r.name ? ' · ' + esc(r.email) : '') + (r.article_id ? ' · Story ' + esc(r.article_id) : '') + '</small>' +
      body + '</div>' +
      '<div class="item__actions">' + reply + story + moves + '<button type="button" class="icon-sm icon-sm--bad" data-act="del" aria-label="Delete request">✕</button></div></li>';
  }
  function linkify(text) {
    var url = /^https?:\/\/\S+$/.test(text) ? U.safeUrl(text) : '';
    return url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + '</a>' : esc(text);
  }

  /* ================================================================ Traffic dashboard */
  var range = 30;
  VIEWS.dashboard = function (out) {
    var from = new Date(Date.now() + 8 * 3600000 - (range - 1) * 86400000).toISOString().slice(0, 10);
    return Promise.all([
      db('traffic_daily?select=day,path,views,visitors&day=gte.' + from + '&limit=10000'),
      db('traffic_dims?select=day,dim,value,views&day=gte.' + from + '&limit=10000'),
    ]).then(function (res) {
      var rows = res[0] || [], dims = res[1] || [];
      var days = [];
      for (var i = range - 1; i >= 0; i--) days.push(new Date(Date.now() + 8 * 3600000 - i * 86400000).toISOString().slice(0, 10));
      var perDay = {}; days.forEach(function (d) { perDay[d] = { views: 0, visitors: 0 }; });
      var pages = {}, totalV = 0, totalU = 0;
      rows.forEach(function (r) {
        if (perDay[r.day]) { perDay[r.day].views += r.views; perDay[r.day].visitors += r.visitors; }
        pages[r.path] = (pages[r.path] || 0) + r.views; totalV += r.views; totalU += r.visitors;
      });
      var today = perDay[days[days.length - 1]] || { views: 0, visitors: 0 };
      function group(dim) {
        var m = {}; dims.filter(function (d) { return d.dim === dim; }).forEach(function (d) { m[d.value] = (m[d.value] || 0) + d.views; });
        return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
      }
      var topPages = Object.keys(pages).map(function (k) { return [k, pages[k]]; }).sort(function (a, b) { return b[1] - a[1]; });

      out.innerHTML =
        '<div class="toolbar"><div class="seg" role="group" aria-label="Date range">' + [7, 30, 90].map(function (n) {
          return '<button type="button" data-range="' + n + '" aria-pressed="' + (n === range) + '">' + n + ' days</button>';
        }).join('') + '</div><button class="btn btn--ghost btn--sm" type="button" data-refresh>Refresh</button></div>' +
        '<div class="kpis">' +
          kpi('Page views', num(totalV), 'last ' + range + ' days') +
          kpi('Visitors', num(totalU), 'unique per day, summed') +
          kpi('Today', num(today.views), num(today.visitors) + ' visitors') +
          kpi('Views / visitor', totalU ? (totalV / totalU).toFixed(1) : '–', 'average') +
        '</div>' +
        '<div class="card"><h2 class="card__h">Views per day</h2>' + barChart(days, perDay) + '</div>' +
        '<div class="grid-2">' +
          table('Top pages', topPages.slice(0, 12), totalV, function (p) { return '<a href="' + esc(p) + '" target="_blank" rel="noopener">' + esc(prettyPath(p)) + '</a>'; }) +
          table('Where visitors come from', group('source').slice(0, 12), totalV) +
          table('Devices', group('device'), totalV) +
          table('Countries', group('country').slice(0, 12), totalV, countryName) +
        '</div>' +
        '<p class="muted small">Counts are anonymous daily totals (no IP addresses or cookies). Bots and the admin panel are excluded. Times are Malaysia time.</p>';
      $$('[data-range]', out).forEach(function (b) { b.addEventListener('click', function () { range = +b.dataset.range; route(); }); });
      $('[data-refresh]', out).addEventListener('click', route);
    });
  };
  function kpi(label, value, sub) { return '<div class="kpi"><span>' + esc(label) + '</span><b>' + esc(value) + '</b><small>' + esc(sub) + '</small></div>'; }
  function prettyPath(p) {
    if (p === '/' || p === '/index.html') return 'Homepage';
    var m = /[?&]id=([^&]+)/.exec(p); if (/article/.test(p) && m) return 'Story: ' + decodeURIComponent(m[1]);
    m = /[?&]c=([^&]+)/.exec(p); if (/category/.test(p) && m) return 'Category: ' + decodeURIComponent(m[1]);
    m = /[?&]p=([^&]+)/.exec(p); if (/page\.html/.test(p) && m) return 'Page: ' + decodeURIComponent(m[1]);
    return p;
  }
  function countryName(c) {
    try { return esc(new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c); } catch (e) { return esc(c); }
  }
  function table(title, rows, total, fmt) {
    var body = rows.length ? rows.map(function (r) {
      var pct = total ? Math.round(r[1] / total * 100) : 0;
      return '<li><span class="t__name">' + (fmt ? fmt(r[0]) : esc(r[0])) + '</span><span class="t__bar" style="--w:' + pct + '%"></span><b>' + num(r[1]) + '</b></li>';
    }).join('') : '<li class="muted">No data yet.</li>';
    return '<div class="card"><h2 class="card__h">' + esc(title) + '</h2><ol class="t">' + body + '</ol></div>';
  }
  function barChart(days, perDay) {
    var max = Math.max.apply(null, days.map(function (d) { return perDay[d].views; }).concat([1]));
    var W = 720, H = 200, pad = 26, bw = (W - pad) / days.length;
    var bars = days.map(function (d, i) {
      var v = perDay[d].views, h = Math.round((H - 30) * v / max);
      var x = pad + i * bw + bw * 0.15, y = H - 20 - h;
      return '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + Math.max(h, v ? 2 : 0) + '" rx="2"><title>' + d + ': ' + v + ' views, ' + perDay[d].visitors + ' visitors</title></rect>';
    }).join('');
    var step = Math.ceil(days.length / 6);
    var labels = days.map(function (d, i) { return i % step === 0 ? '<text x="' + (pad + i * bw + bw / 2).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + d.slice(8) + '/' + d.slice(5, 7) + '</text>' : ''; }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Page views per day"><line x1="' + pad + '" x2="' + W + '" y1="' + (H - 20) + '" y2="' + (H - 20) + '"/><text x="0" y="14">' + num(max) + '</text>' + bars + labels + '</svg>';
  }

  /* ================================================================ Headlines */
  VIEWS.headlines = function (out) {
    return db('headlines?select=*&order=pinned.desc,position.asc,published_at.desc').then(function (rows) {
      rows = rows || [];
      out.innerHTML =
        '<div class="toolbar"><p class="muted">Pinned headlines show first on the homepage (hero and top stories), in this order. Your own stories appear as “NEWSHUB.MY Original”.</p>' +
        '<div class="toolbar__actions"><button class="btn btn--red" type="button" data-new-story>+ Write story</button><button class="btn btn--ghost" type="button" data-pick>Choose from news</button></div></div>' +
        (rows.length ? '<ul class="items">' + rows.map(headlineItem).join('') + '</ul>' : '<div class="empty"><b>No headlines yet.</b><p>Write your own story, or choose a story from the news feed to pin it to the top of the homepage.</p></div>');
      $('[data-new-story]', out).addEventListener('click', function () { editHeadline({ kind: 'story', status: 'draft', pinned: true, category: 'malaysia' }); });
      $('[data-pick]', out).addEventListener('click', pickFromNews);
      $$('[data-h]', out).forEach(function (li) {
        var row = rows.filter(function (r) { return String(r.id) === li.dataset.h; })[0];
        li.addEventListener('click', function (e) {
          var act = e.target.closest('[data-act]'); if (!act) return;
          var a = act.dataset.act;
          if (a === 'edit') editHeadline(row);
          if (a === 'del') confirmDo('Delete “' + row.title + '”?', function () { return db('headlines?id=eq.' + row.id, { method: 'DELETE' }); }, 'Deleted');
          if (a === 'pub') db('headlines?id=eq.' + row.id, { method: 'PATCH', body: { status: row.status === 'published' ? 'draft' : 'published' } }).then(function () { toast(row.status === 'published' ? 'Moved to drafts' : 'Published'); route(); }, function (er) { toast(friendly(er), true); });
          if (a === 'up' || a === 'down') move(rows, row, a === 'up' ? -1 : 1);
        });
      });
    });
  };
  function headlineItem(r) {
    var img = U.safeUrl(r.image_url);
    var link = r.kind === 'story' ? '/article.html?id=nh-' + r.id : '/article.html?id=' + encodeURIComponent(r.article_id);
    return '<li class="item" data-h="' + r.id + '">' +
      '<div class="item__thumb">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') + '</div>' +
      '<div class="item__body"><div class="item__meta">' +
        '<span class="pill ' + (r.status === 'published' ? 'pill--ok' : '') + '">' + (r.status === 'published' ? 'Published' : 'Draft') + '</span>' +
        '<span class="pill">' + (r.kind === 'story' ? 'Own story' : 'Picked') + '</span>' +
        (r.pinned ? '<span class="pill pill--blue">Pinned #' + (r.position + 1) + '</span>' : '') +
        (r.is_breaking ? '<span class="pill pill--red">Breaking</span>' : '') +
      '</div><b class="item__title">' + esc(r.title) + '</b><small class="muted">' + esc(labelCat(r.category)) + ' · ' + esc(fmtDate(r.published_at)) + '</small></div>' +
      '<div class="item__actions">' +
        (r.pinned ? '<button type="button" class="icon-sm" data-act="up" aria-label="Move up">↑</button><button type="button" class="icon-sm" data-act="down" aria-label="Move down">↓</button>' : '') +
        '<a class="icon-sm" href="' + esc(link) + '" target="_blank" rel="noopener" aria-label="View on site">↗</a>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-act="pub">' + (r.status === 'published' ? 'Unpublish' : 'Publish') + '</button>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-act="edit">Edit</button>' +
        '<button type="button" class="icon-sm icon-sm--bad" data-act="del" aria-label="Delete">✕</button>' +
      '</div></li>';
  }
  function labelCat(c) { var m = CATEGORIES.filter(function (x) { return x[0] === c; })[0]; return m ? m[1] : c; }
  function move(rows, row, dir) {
    var pinned = rows.filter(function (r) { return r.pinned; });
    var i = pinned.indexOf(row), j = i + dir;
    if (j < 0 || j >= pinned.length) return;
    var tmp = pinned[i]; pinned[i] = pinned[j]; pinned[j] = tmp;
    Promise.all(pinned.map(function (r, k) { return r.position === k ? null : db('headlines?id=eq.' + r.id, { method: 'PATCH', body: { position: k }, prefer: 'return=minimal' }); }))
      .then(route, function (e) { toast(friendly(e), true); });
  }

  function pickFromNews() {
    var dlg = modal('Choose a story from the news feed',
      '<div class="pick"><div class="pick__search"><input class="input" type="search" placeholder="Search stories, e.g. Maxis, scam, iPhone" data-q><button class="btn btn--ghost" type="button" data-go>Search</button></div><ul class="pick__list" data-list><li class="muted">Loading latest stories…</li></ul></div>', null);
    var list = $('[data-list]', dlg.el);
    function load(q) {
      list.innerHTML = '<li class="muted">Loading…</li>';
      var url = q ? '/api/news/search?limit=30&q=' + encodeURIComponent(q) : '/api/news?limit=30';
      fetch(url).then(function (r) { return r.json(); }).then(function (j) {
        var arts = (j.articles || []).filter(function (a) { return a.type === 'aggregated'; });
        list.innerHTML = arts.length ? arts.map(function (a, i) {
          var img = U.safeUrl(a.image);
          return '<li><div class="item__thumb">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') + '</div><div><b>' + esc(a.title) + '</b><small class="muted">' + esc(a.source) + ' · ' + esc(fmtDate(a.published_at)) + '</small></div><button class="btn btn--red btn--sm" type="button" data-i="' + i + '">Choose</button></li>';
        }).join('') : '<li class="muted">No stories found.</li>';
        $$('[data-i]', list).forEach(function (b) {
          b.addEventListener('click', function () {
            var a = arts[+b.dataset.i];
            dlg.close();
            editHeadline({ kind: 'pick', article_id: a.id, title: a.title, excerpt: a.excerpt, image_url: a.image, category: a.category, source: a.source, author: a.author, link_url: a.original_url, published_at: a.published_at, status: 'published', pinned: true });
          });
        });
      }).catch(function () { list.innerHTML = '<li class="muted">Could not load the news feed.</li>'; });
    }
    $('[data-go]', dlg.el).addEventListener('click', function () { load($('[data-q]', dlg.el).value.trim()); });
    $('[data-q]', dlg.el).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); load(e.target.value.trim()); } });
    load('');
  }

  function editHeadline(h) {
    var isStory = h.kind === 'story';
    var html =
      '<form class="form" data-form novalidate>' +
      (isStory ? '' : '<p class="note">Picked from <b>' + esc(h.source || 'the feed') + '</b>. You can adjust the headline and summary shown on NEWSHUB.MY; readers still go to the publisher for the full story.</p>') +
      field('Headline', '<input class="input" name="title" required maxlength="300" value="' + esc(h.title || '') + '">') +
      field('Summary', '<textarea class="textarea" name="excerpt" rows="3" maxlength="600">' + esc(h.excerpt || '') + '</textarea>', 'Shown on cards and under the headline. Up to 600 characters.') +
      (isStory ? field('Story', richEditor('body', h.body_html || '')) : '') +
      imageField('Main image', 'image_url', h.image_url, 'Landscape, at least 1200 × 675 px.') +
      '<div class="form__row">' +
        field('Category', '<select class="input" name="category">' + CATEGORIES.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === h.category ? ' selected' : '') + '>' + esc(c[1]) + '</option>'; }).join('') + '</select>') +
        field('Author', '<input class="input" name="author" maxlength="120" value="' + esc(h.author || '') + '">') +
      '</div>' +
      (isStory ? field('Source / byline label', '<input class="input" name="source" maxlength="120" placeholder="NEWSHUB.MY" value="' + esc(h.source || '') + '">') : '') +
      field(isStory ? 'Link (optional)' : 'Publisher link', '<input class="input" name="link_url" type="url" maxlength="1000" value="' + esc(h.link_url || '') + '"' + (isStory ? '' : ' required') + '>') +
      '<div class="form__row">' +
        field('Publish date', '<input class="input" name="published_at" type="datetime-local" value="' + esc(toLocalInput(h.published_at || new Date().toISOString())) + '">') +
        field('Status', '<select class="input" name="status"><option value="published"' + (h.status === 'published' ? ' selected' : '') + '>Published</option><option value="draft"' + (h.status !== 'published' ? ' selected' : '') + '>Draft</option></select>') +
      '</div>' +
      '<div class="checks">' +
        check('pinned', 'Pin to the top of the homepage', h.pinned !== false) +
        check('is_breaking', 'Show as Breaking News (verified)', !!h.is_breaking) +
      '</div>' +
      '</form>';
    var dlg = modal(h.id ? 'Edit headline' : (isStory ? 'Write a story' : 'Pin a story'), html, function (form, btn) {
      if (!form.checkValidity()) { form.reportValidity(); return Promise.reject(null); }
      var body = {
        title: form.title.value.trim(), excerpt: form.excerpt.value.trim(), category: form.category.value,
        author: form.author.value.trim() || null, link_url: form.link_url.value.trim() || null,
        published_at: fromLocalInput(form.published_at.value) || new Date().toISOString(), status: form.status.value,
        pinned: form.pinned.checked, is_breaking: form.is_breaking.checked, image_url: form.image_url.value || null,
      };
      if (isStory) { body.body_html = U.sanitizeHtml(getEditor(form, 'body')); body.source = form.source.value.trim() || null; }
      if (!h.id) {
        body.kind = h.kind; body.article_id = h.article_id || null; body.source = body.source || h.source || null;
        return db('headlines?select=position&pinned=eq.true&order=position.desc&limit=1').then(function (r) {
          body.position = r && r[0] ? r[0].position + 1 : 0;
          return db('headlines', { method: 'POST', body: body });
        });
      }
      return db('headlines?id=eq.' + h.id, { method: 'PATCH', body: body });
    }, h.id ? 'Save changes' : 'Save');
    bindImageFields(dlg.el, 'stories');
    bindEditors(dlg.el);
  }

  /* ================================================================ Ads */
  VIEWS.ads = function (out) {
    return Promise.all([db('ads?select=*&order=created_at.desc'), db('site_settings?select=value&key=eq.ads_show_placeholders')]).then(function (res) {
      var rows = res[0] || [];
      var showPh = !(res[1] && res[1][0] && res[1][0].value === false);
      out.innerHTML =
        '<div class="toolbar"><p class="muted">Upload an image banner or paste HTML from your ad network. Several active ads in one slot rotate randomly.</p>' +
        '<div class="toolbar__actions"><label class="switch"><input type="checkbox" data-ph' + (showPh ? ' checked' : '') + '><span>Show grey placeholders in empty slots</span></label></div></div>' +
        Object.keys(SLOTS).map(function (slot) {
          var s = SLOTS[slot];
          var list = rows.filter(function (r) { return r.slot === slot; });
          return '<section class="card slot"><div class="slot__head"><div><h2 class="card__h">' + esc(s.name) + ' <span class="pill">' + esc(s.size) + ' px</span></h2><p class="muted small">' + esc(s.where) + '</p></div>' +
            '<button class="btn btn--red btn--sm" type="button" data-add="' + slot + '">+ Add banner</button></div>' +
            (list.length ? '<ul class="items">' + list.map(adItem).join('') + '</ul>' : '<p class="muted small">No banners in this slot.</p>') + '</section>';
        }).join('');
      $('[data-ph]', out).addEventListener('change', function (e) {
        db('site_settings', { method: 'POST', body: { key: 'ads_show_placeholders', value: e.target.checked }, prefer: 'resolution=merge-duplicates,return=minimal' })
          .then(function () { toast('Saved'); }, function (er) { toast(friendly(er), true); });
      });
      $$('[data-add]', out).forEach(function (b) { b.addEventListener('click', function () { editAd({ slot: b.dataset.add, kind: 'image', active: true }); }); });
      $$('[data-ad]', out).forEach(function (li) {
        var row = rows.filter(function (r) { return r.id === li.dataset.ad; })[0];
        li.addEventListener('click', function (e) {
          var act = e.target.closest('[data-act]'); if (!act) return;
          if (act.dataset.act === 'edit') editAd(row);
          if (act.dataset.act === 'del') confirmDo('Delete the banner “' + row.name + '”?', function () { return db('ads?id=eq.' + row.id, { method: 'DELETE' }); }, 'Banner deleted');
          if (act.dataset.act === 'toggle') db('ads?id=eq.' + row.id, { method: 'PATCH', body: { active: !row.active } }).then(function () { toast(row.active ? 'Paused' : 'Activated'); route(); }, function (er) { toast(friendly(er), true); });
        });
      });
    });
  };
  function adState(r) {
    var now = Date.now();
    if (!r.active) return ['Paused', ''];
    if (r.starts_at && new Date(r.starts_at).getTime() > now) return ['Scheduled', 'pill--blue'];
    if (r.ends_at && new Date(r.ends_at).getTime() <= now) return ['Ended', ''];
    return ['Live', 'pill--ok'];
  }
  function adItem(r) {
    var st = adState(r);
    var img = U.safeUrl(r.image_url);
    var thumb = r.kind === 'html' ? '<span class="item__code">&lt;/&gt;</span>' : (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '');
    return '<li class="item" data-ad="' + r.id + '"><div class="item__thumb item__thumb--ad">' + thumb + '</div>' +
      '<div class="item__body"><div class="item__meta"><span class="pill ' + st[1] + '">' + st[0] + '</span><span class="pill">' + (r.kind === 'html' ? 'HTML' : 'Image') + '</span></div>' +
      '<b class="item__title">' + esc(r.name) + '</b><small class="muted">' + (r.starts_at || r.ends_at ? esc((r.starts_at ? fmtDate(r.starts_at) : 'now') + ' → ' + (r.ends_at ? fmtDate(r.ends_at) : 'no end')) : 'Runs continuously') + '</small></div>' +
      '<div class="item__actions"><button type="button" class="btn btn--ghost btn--sm" data-act="toggle">' + (r.active ? 'Pause' : 'Activate') + '</button><button type="button" class="btn btn--ghost btn--sm" data-act="edit">Edit</button><button type="button" class="icon-sm icon-sm--bad" data-act="del" aria-label="Delete">✕</button></div></li>';
  }
  function editAd(ad) {
    var s = SLOTS[ad.slot];
    var html = '<form class="form" data-form novalidate>' +
      '<p class="note">' + esc(s.name) + ' — recommended size <b>' + esc(s.size) + ' px</b>. ' + esc(s.where) + '.</p>' +
      field('Name (for your reference)', '<input class="input" name="name" required maxlength="120" value="' + esc(ad.name || '') + '" placeholder="e.g. Maxis December campaign">') +
      '<div class="form__row">' + field('Slot', '<select class="input" name="slot">' + Object.keys(SLOTS).map(function (k) { return '<option value="' + k + '"' + (k === ad.slot ? ' selected' : '') + '>' + esc(SLOTS[k].name + ' (' + SLOTS[k].size + ')') + '</option>'; }).join('') + '</select>') +
      field('Type', '<div class="seg" role="radiogroup"><label><input type="radio" name="kind" value="image"' + (ad.kind !== 'html' ? ' checked' : '') + '><span>Image banner</span></label><label><input type="radio" name="kind" value="html"' + (ad.kind === 'html' ? ' checked' : '') + '><span>HTML / ad code</span></label></div>') + '</div>' +
      '<div data-kind="image">' +
        imageField('Banner image', 'image_url', ad.image_url, 'PNG, JPG, WebP or GIF, up to 5 MB.') +
        imageField('Mobile image (optional)', 'mobile_image_url', ad.mobile_image_url, 'Shown on phones instead, e.g. 320 × 50 for the leaderboard.') +
        field('Click-through link', '<input class="input" name="link_url" type="url" maxlength="1000" placeholder="https://" value="' + esc(ad.link_url || '') + '">') +
        field('Alt text', '<input class="input" name="alt" maxlength="200" placeholder="Describe the banner for screen readers" value="' + esc(ad.alt || '') + '">') +
      '</div>' +
      '<div data-kind="html">' +
        field('Ad HTML code', '<textarea class="textarea code" name="html" rows="8" maxlength="50000" spellcheck="false" placeholder="Paste the code from Google AdSense or your ad network">' + esc(ad.html || '') + '</textarea>', 'Runs in a sealed frame on the live site, so it cannot read or change your pages.') +
      '</div>' +
      '<div class="form__row">' + field('Start (optional)', '<input class="input" name="starts_at" type="datetime-local" value="' + esc(toLocalInput(ad.starts_at)) + '">') +
        field('End (optional)', '<input class="input" name="ends_at" type="datetime-local" value="' + esc(toLocalInput(ad.ends_at)) + '">') + '</div>' +
      '<div class="checks">' + check('active', 'Active', ad.active !== false) + '</div>' +
      '</form>';
    var dlg = modal(ad.id ? 'Edit banner' : 'Add banner', html, function (form) {
      if (!form.checkValidity()) { form.reportValidity(); return Promise.reject(null); }
      var kind = $('input[name="kind"]:checked', form).value;
      if (kind === 'image' && !form.image_url.value) { toast('Upload a banner image first.', true); return Promise.reject(null); }
      if (kind === 'html' && !form.html.value.trim()) { toast('Paste the ad HTML code.', true); return Promise.reject(null); }
      var body = {
        name: form.name.value.trim(), slot: form.slot.value, kind: kind,
        image_url: form.image_url.value || null, mobile_image_url: form.mobile_image_url.value || null,
        link_url: form.link_url.value.trim() || null, alt: form.alt.value.trim() || null,
        html: kind === 'html' ? form.html.value : null, active: form.active.checked,
        starts_at: fromLocalInput(form.starts_at.value), ends_at: fromLocalInput(form.ends_at.value),
      };
      if (body.starts_at && body.ends_at && body.ends_at <= body.starts_at) { toast('The end must be after the start.', true); return Promise.reject(null); }
      return ad.id ? db('ads?id=eq.' + ad.id, { method: 'PATCH', body: body }) : db('ads', { method: 'POST', body: body });
    }, ad.id ? 'Save changes' : 'Add banner');
    var form = $('[data-form]', dlg.el);
    function syncKind() {
      var k = $('input[name="kind"]:checked', form).value;
      $$('[data-kind]', form).forEach(function (el) { el.hidden = el.dataset.kind !== k; });
    }
    $$('input[name="kind"]', form).forEach(function (r) { r.addEventListener('change', syncKind); });
    syncKind();
    bindImageFields(dlg.el, 'ads');
  }

  /* ================================================================ Pages */
  VIEWS.pages = function (out) {
    var slug = location.hash.split('/')[1];
    if (slug) return editPage(out, slug);
    return db('site_pages?select=slug,title,updated_at,updated_by&order=sort').then(function (rows) {
      out.innerHTML = '<p class="muted">These pages are linked from the footer of every page.</p><ul class="items">' + (rows || []).map(function (p) {
        return '<li class="item item--link"><a href="#pages/' + esc(p.slug) + '"><div class="item__body"><b class="item__title">' + esc(p.title) + '</b><small class="muted">Updated ' + esc(fmtDate(p.updated_at)) + (p.updated_by && p.updated_by !== 'seed' ? ' by ' + esc(p.updated_by) : '') + '</small></div><span class="btn btn--ghost btn--sm">Edit</span></a></li>';
      }).join('') + '</ul>';
    });
  };
  function pageUrl(slug) { return { about: '/about.html', contact: '/contact.html', privacy: '/privacy.html', terms: '/terms.html' }[slug] || '/page.html?p=' + slug; }
  function editPage(out, slug) {
    return db('site_pages?select=*&slug=eq.' + encodeURIComponent(slug)).then(function (rows) {
      var p = rows && rows[0];
      if (!p) { out.innerHTML = '<div class="empty"><b>Page not found.</b><p><a href="#pages">Back to pages</a></p></div>'; return; }
      $('[data-title]').textContent = p.title;
      out.innerHTML = '<a class="back" href="#pages">← All pages</a><form class="form card" data-form novalidate>' +
        field('Page title', '<input class="input" name="title" required maxlength="160" value="' + esc(p.title) + '">') +
        field('Content', richEditor('body', p.body_html)) +
        (slug === 'contact' ? '<p class="muted small">The contact form is shown next to this text automatically.</p>' : '') +
        '<div class="form__actions"><a class="btn btn--ghost" href="' + esc(pageUrl(slug)) + '" target="_blank" rel="noopener">View page ↗</a><button class="btn btn--red" type="submit">Save page</button></div></form>';
      bindEditors(out);
      $('[data-form]', out).addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
        var btn = $('button[type="submit"]', f); setBusy(btn, true);
        db('site_pages?slug=eq.' + encodeURIComponent(slug), { method: 'PATCH', body: { title: f.title.value.trim(), body_html: U.sanitizeHtml(getEditor(f, 'body')), updated_by: me.email } })
          .then(function () { toast('Page saved — live within about a minute'); }, function (er) { toast(friendly(er), true); })
          .finally(function () { setBusy(btn, false); });
      });
    });
  }

  /* ================================================================ Site settings */
  function loadSettings() {
    return db('site_settings?select=key,value').then(function (rows) {
      var s = {}; (rows || []).forEach(function (r) { s[r.key] = r.value; }); return s;
    });
  }
  function saveSettings(obj) {
    var rows = Object.keys(obj).map(function (k) { return { key: k, value: obj[k], updated_by: me.email }; });
    return db('site_settings', { method: 'POST', body: rows, prefer: 'resolution=merge-duplicates,return=minimal' });
  }
  VIEWS.settings = function (out) {
    return loadSettings().then(function (s) {
      var social = s.social || {};
      out.innerHTML = '<form class="form" data-form novalidate>' +
        '<section class="card"><h2 class="card__h">About NEWSHUB.MY (footer)</h2>' +
          field('About text', '<textarea class="textarea" name="footer_about" rows="3" maxlength="400">' + esc(s.footer_about || '') + '</textarea>', 'Shown under the logo in the footer of every page.') +
          field('Copyright line', '<input class="input" name="footer_copyright" maxlength="200" value="' + esc(s.footer_copyright || '') + '">', 'Use {year} for the current year.') +
          field('Footer note', '<input class="input" name="footer_note" maxlength="300" value="' + esc(s.footer_note || '') + '">') +
          field('Contact email', '<input class="input" name="contact_email" type="email" maxlength="254" value="' + esc(s.contact_email || '') + '">', 'Shown in the footer.') +
          '<p class="muted small">The full About Us page is under <a href="#pages/about">Pages → About Us</a>.</p>' +
        '</section>' +
        '<section class="card"><h2 class="card__h">Social media links</h2><p class="muted small">Leave blank to hide an icon.</p>' +
          '<div class="form__grid">' + ['facebook', 'instagram', 'x', 'youtube', 'tiktok', 'telegram'].map(function (k) {
            return field({ x: 'X (Twitter)', tiktok: 'TikTok', youtube: 'YouTube' }[k] || k.charAt(0).toUpperCase() + k.slice(1), '<input class="input" name="social_' + k + '" type="url" placeholder="https://" maxlength="300" value="' + esc(social[k] || '') + '">');
          }).join('') + '</div>' +
        '</section>' +
        '<div class="form__actions form__actions--sticky"><button class="btn btn--red" type="submit">Save settings</button></div></form>';
      $('[data-form]', out).addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
        var btn = $('button[type="submit"]', f); setBusy(btn, true);
        var soc = {}; ['facebook', 'instagram', 'x', 'youtube', 'tiktok', 'telegram'].forEach(function (k) { soc[k] = f['social_' + k].value.trim(); });
        saveSettings({ footer_about: f.footer_about.value.trim(), footer_copyright: f.footer_copyright.value.trim(), footer_note: f.footer_note.value.trim(), contact_email: f.contact_email.value.trim(), social: soc })
          .then(function () { toast('Settings saved — live within about a minute'); }, function (er) { toast(friendly(er), true); })
          .finally(function () { setBusy(btn, false); });
      });
    });
  };

  /* ================================================================ App icon */
  VIEWS.icon = function (out) {
    return loadSettings().then(function (s) {
      var icon = s.app_icon && typeof s.app_icon === 'object' && s.app_icon.png512 ? s.app_icon : null;
      var cur = icon ? icon.png512 : '/assets/images/icon-512.png';
      out.innerHTML = '<section class="card icon-card">' +
        '<div class="icon-preview"><img src="' + esc(cur) + '" alt="Current app icon" data-cur><div class="icon-preview__phone"><img src="' + esc(cur) + '" alt="" data-cur2><span>NEWSHUB.MY</span></div></div>' +
        '<div><h2 class="card__h">App icon</h2><p class="muted">Used for the browser tab, the phone home screen and the installed app. Upload a <b>square</b> PNG or JPG, at least <b>512 × 512 px</b>. Keep important parts away from the edges — phones may round the corners.</p>' +
        '<label class="btn btn--red upload"><input type="file" accept="image/png,image/jpeg,image/webp" data-file hidden>Upload new icon</label> ' +
        (icon ? '<button class="btn btn--ghost" type="button" data-reset>Use default icon</button>' : '') +
        '<p class="form-msg" data-msg></p></div></section>';
      $('[data-file]', out).addEventListener('change', function (e) {
        var file = e.target.files[0]; e.target.value = '';
        var err = checkImage(file, 5); if (err) { toast(err, true); return; }
        var msg = $('[data-msg]', out); msg.className = 'form-msg'; msg.textContent = 'Processing…';
        makeIcons(file).then(function (blobs) {
          msg.textContent = 'Uploading…';
          var keys = Object.keys(blobs);
          return Promise.all(keys.map(function (k) { return upload(new File([blobs[k]], k + '.png', { type: 'image/png' }), 'icons'); })).then(function (urls) {
            var val = {}; keys.forEach(function (k, i) { val[k] = urls[i]; });
            return saveSettings({ app_icon: val });
          });
        }).then(function () { toast('App icon updated'); route(); }, function (er) { msg.className = 'form-msg is-err'; msg.textContent = friendly(er); });
      });
      var reset = $('[data-reset]', out);
      if (reset) reset.addEventListener('click', function () { saveSettings({ app_icon: {} }).then(function () { toast('Default icon restored'); route(); }, function (er) { toast(friendly(er), true); }); });
    });
  };
  function makeIcons(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        if (img.naturalWidth < 192 || img.naturalHeight < 192) { reject(new Error('The image is too small — use at least 512 × 512 px.')); return; }
        var side = Math.min(img.naturalWidth, img.naturalHeight);
        var sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
        var sizes = { png512: 512, png192: 192, png180: 180, png32: 32 };
        var out = {}, keys = Object.keys(sizes), done = 0;
        keys.forEach(function (k) {
          var c = document.createElement('canvas'); c.width = c.height = sizes[k];
          var g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
          g.drawImage(img, sx, sy, side, side, 0, 0, sizes[k], sizes[k]);
          c.toBlob(function (b) { out[k] = b; if (++done === keys.length) resolve(out); }, 'image/png');
        });
        URL.revokeObjectURL(img.src);
      };
      img.onerror = function () { reject(new Error('Could not read that image.')); };
      img.src = URL.createObjectURL(file);
    });
  }

  /* ================================================================ Media library */
  var MEDIA_FOLDERS = [['ads', 'Ad banners'], ['stories', 'Story images'], ['icons', 'App icons'], ['avatars', 'Profile photos']];
  function storageList(folder) {
    return token().then(function (t) {
      return fetch(SB.url + '/storage/v1/object/list/media', {
        method: 'POST',
        headers: { apikey: SB.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: folder, limit: 500, sortBy: { column: 'created_at', order: 'desc' } }),
      });
    }).then(function (r) {
      if (!r.ok) throw new Error('Could not list files (' + r.status + ')');
      return r.json();
    }).then(function (rows) {
      return (rows || []).filter(function (f) { return f.id; }).map(function (f) { f.path = folder + '/' + f.name; return f; });
    });
  }
  function storageDelete(paths) {
    return token().then(function (t) {
      return fetch(SB.url + '/storage/v1/object/media', {
        method: 'DELETE',
        headers: { apikey: SB.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: paths }),
      });
    }).then(function (r) { if (!r.ok) throw new Error('Delete failed (' + r.status + ')'); return r.json(); });
  }
  function fmtSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }

  VIEWS.media = function (out) {
    return Promise.all([
      Promise.all(MEDIA_FOLDERS.map(function (f) { return storageList(f[0]); })),
      db('ads?select=name,image_url,mobile_image_url'),
      db('headlines?select=title,image_url,body_html'),
      db('site_settings?select=value&key=eq.app_icon'),
      db('admin_users?select=email,avatar_url'),
    ]).then(function (res) {
      // Where each file is used, so deleting a live image needs a clear confirmation.
      var used = {};
      function mark(url, where) {
        var m = /\/object\/public\/media\/(.+?)(?:["?\s]|$)/.exec(url || '');
        if (m) (used[decodeURIComponent(m[1])] = used[decodeURIComponent(m[1])] || []).push(where);
      }
      (res[1] || []).forEach(function (a) { mark(a.image_url, 'Ad: ' + a.name); mark(a.mobile_image_url, 'Ad (mobile): ' + a.name); });
      (res[2] || []).forEach(function (h) {
        mark(h.image_url, 'Headline: ' + h.title);
        (String(h.body_html || '').match(/https:\/\/[^"'\s<>]+\/object\/public\/media\/[^"'\s<>]+/g) || []).forEach(function (u) { mark(u + '"', 'Story text: ' + h.title); });
      });
      var icon = res[3] && res[3][0] && res[3][0].value;
      if (icon && typeof icon === 'object') Object.keys(icon).forEach(function (k) { mark(icon[k], 'App icon'); });
      (res[4] || []).forEach(function (a) { mark(a.avatar_url, 'Profile photo: ' + a.email); });

      var files = [].concat.apply([], res[0]);
      var total = files.reduce(function (n, f) { return n + ((f.metadata && f.metadata.size) || 0); }, 0);
      var unused = files.filter(function (f) { return !used[f.path]; });
      out.innerHTML = '<div class="toolbar"><p class="muted">Every image uploaded in the admin panel: ' + files.length + ' files, ' + fmtSize(total) + '. Files marked “Not used” are not shown anywhere on the site.</p>' +
        (unused.length ? '<div class="toolbar__actions"><button class="btn btn--ghost btn--sm" type="button" data-del-unused>Delete ' + unused.length + ' unused</button></div>' : '') + '</div>' +
        MEDIA_FOLDERS.map(function (f) {
          var list = res[0][MEDIA_FOLDERS.indexOf(f)];
          return '<section class="card"><h2 class="card__h">' + esc(f[1]) + ' <span class="pill">' + list.length + '</span></h2>' +
            (list.length ? '<ul class="media-grid">' + list.map(function (x) {
              var url = SB.url + '/storage/v1/object/public/media/' + x.path;
              var where = used[x.path];
              return '<li class="media-item" data-path="' + esc(x.path) + '"><a class="media-item__img" href="' + esc(url) + '" target="_blank" rel="noopener"><img src="' + esc(url) + '" alt="" loading="lazy"></a>' +
                '<div class="media-item__info"><span class="pill ' + (where ? 'pill--ok' : '') + '" title="' + esc(where ? where.join('\n') : '') + '">' + (where ? 'In use' : 'Not used') + '</span>' +
                '<small class="muted">' + esc(fmtSize((x.metadata && x.metadata.size) || 0)) + ' · ' + esc(fmtDate(x.created_at)) + '</small>' +
                (where ? '<small class="muted media-item__where">' + esc(where.join(', ')) + '</small>' : '') + '</div>' +
                '<div class="media-item__actions"><button type="button" class="btn btn--ghost btn--sm" data-copy-url>Copy link</button><button type="button" class="btn btn--ghost btn--sm media-item__del" data-del>Delete</button></div></li>';
            }).join('') + '</ul>' : '<p class="muted small">No files.</p>') + '</section>';
        }).join('');

      $$('[data-path]', out).forEach(function (li) {
        var path = li.dataset.path, url = SB.url + '/storage/v1/object/public/media/' + path;
        $('[data-copy-url]', li).addEventListener('click', function () {
          (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link copied'); }, function () { prompt('Copy this link:', url); });
        });
        $('[data-del]', li).addEventListener('click', function () {
          var where = used[path];
          var q = where ? 'This image is still used by:\n• ' + where.join('\n• ') + '\n\nDelete it anyway? It will show as a broken image there.' : 'Delete this image permanently?';
          confirmDo(q, function () { return storageDelete([path]); }, 'Image deleted');
        });
      });
      var bulk = $('[data-del-unused]', out);
      if (bulk) bulk.addEventListener('click', function () {
        confirmDo('Delete ' + unused.length + ' images that are not used anywhere on the site?', function () { return storageDelete(unused.map(function (f) { return f.path; })); }, 'Unused images deleted');
      });
    });
  };

  /* ================================================================ Profile */
  VIEWS.profile = function (out) {
    out.innerHTML = '<section class="card profile">' +
      '<div class="profile__head"><div class="avatar avatar--lg">' + (me.avatar_url ? '<img src="' + esc(U.safeUrl(me.avatar_url)) + '" alt="">' : esc((me.display_name || me.email).slice(0, 2).toUpperCase())) + '</div>' +
      '<div><b>' + esc(me.display_name || me.email) + '</b><small class="muted">' + esc(me.email) + ' · ' + (me.role === 'owner' ? 'Owner' : 'Editor') + '</small></div></div>' +
      '<form class="form" data-profile novalidate>' +
        field('Display name', '<input class="input" name="display_name" maxlength="80" value="' + esc(me.display_name || '') + '">') +
        imageField('Profile photo', 'avatar_url', me.avatar_url, 'Square image works best.') +
        '<div class="form__actions"><button class="btn btn--red" type="submit">Save profile</button></div>' +
      '</form></section>' +
      '<section class="card"><h2 class="card__h">Change password</h2><form class="form" data-pass novalidate>' +
        field('New password', '<input class="input" name="password" type="password" autocomplete="new-password" required minlength="10">', 'At least 10 characters.') +
        '<div class="form__actions"><button class="btn btn--ghost" type="submit">Update password</button></div></form></section>' +
      '<section class="card"><h2 class="card__h">Session</h2><p class="muted small">Signed in as ' + esc(me.email) + '.</p><button class="btn btn--ghost" type="button" data-signout>Sign out</button></section>';
    bindImageFields(out, 'avatars');
    $('[data-signout]', out).addEventListener('click', signOut);
    $('[data-profile]', out).addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, btn = $('button[type="submit"]', f); setBusy(btn, true);
      db('admin_users?email=eq.' + encodeURIComponent(me.email), { method: 'PATCH', body: { display_name: f.display_name.value.trim() || null, avatar_url: f.avatar_url.value || null } })
        .then(function (rows) { if (rows && rows[0]) me = rows[0]; renderChrome(); toast('Profile saved'); route(); }, function (er) { toast(friendly(er), true); })
        .finally(function () { setBusy(btn, false); });
    });
    $('[data-pass]', out).addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
      var btn = $('button[type="submit"]', f); setBusy(btn, true);
      token().then(function (t) { return authCall('user', { password: f.password.value, data: { must_change_password: false } }, 'PUT', t); })
        .then(function () { f.reset(); toast('Password updated'); }, function (er) { toast(friendly(er), true); })
        .finally(function () { setBusy(btn, false); });
    });
  };

  /* ================================================================ Admins (owner) */
  VIEWS.admins = function (out) {
    return db('admin_users?select=*&order=created_at').then(function (rows) {
      out.innerHTML = '<section class="card"><h2 class="card__h">Add an admin</h2>' +
        '<p class="muted small">Creates their sign-in account straight away. Give them the email and temporary password; they choose their own password the first time they sign in at <b>' + esc(location.host) + '/admin</b>.</p>' +
        '<form class="form" data-add novalidate><div class="form__row">' +
          field('Email', '<input class="input" name="email" type="email" required autocomplete="off">') +
          field('Role', '<select class="input" name="role"><option value="editor">Editor — manages content</option><option value="owner">Owner — also manages admins</option></select>') +
        '</div>' +
        field('Temporary password', '<div class="pick__search"><input class="input code" name="password" required minlength="10" autocomplete="off"><button class="btn btn--ghost" type="button" data-gen>Generate</button></div>') +
        '<div class="form__actions"><button class="btn btn--red" type="submit">Create admin account</button></div></form></section>' +
        '<ul class="items">' + (rows || []).map(function (a) {
          var self = a.email === me.email;
          return '<li class="item" data-email="' + esc(a.email) + '"><div class="avatar">' + (a.avatar_url ? '<img src="' + esc(U.safeUrl(a.avatar_url)) + '" alt="">' : esc((a.display_name || a.email).slice(0, 2).toUpperCase())) + '</div>' +
            '<div class="item__body"><b class="item__title">' + esc(a.display_name || a.email) + (self ? ' <span class="pill">You</span>' : '') + '</b><small class="muted">' + esc(a.email) + ' · ' + (a.role === 'owner' ? 'Owner' : 'Editor') + '</small></div>' +
            (self ? '' : '<div class="item__actions"><button type="button" class="btn btn--ghost btn--sm" data-act="reset">Reset password</button><button type="button" class="btn btn--ghost btn--sm" data-act="del">Remove</button></div>') + '</li>';
        }).join('') + '</ul>';
      var add = $('[data-add]', out);
      $('[data-gen]', out).addEventListener('click', function () { add.password.value = genPassword(); });
      add.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!add.checkValidity()) { add.reportValidity(); return; }
        var btn = $('button[type="submit"]', add); setBusy(btn, true, 'Creating…');
        var email = add.email.value.trim().toLowerCase(), pw = add.password.value;
        db('rpc/admin_create_account', { method: 'POST', body: { p_email: email, p_password: pw, p_role: add.role.value } })
          .then(function () { showCredentials(email, pw); route(); }, function (er) { toast(friendly(er), true); })
          .finally(function () { setBusy(btn, false); });
      });
      $$('[data-act]', out).forEach(function (b) {
        var email = b.closest('[data-email]').dataset.email;
        b.addEventListener('click', function () {
          if (b.dataset.act === 'del') {
            confirmDo('Remove ' + email + ' as an admin? Their sign-in account is deleted and they lose access immediately.', function () { return db('rpc/admin_remove', { method: 'POST', body: { p_email: email } }); }, 'Admin removed');
          } else {
            if (!confirm('Give ' + email + ' a new temporary password? Their current password stops working.')) return;
            var pw = genPassword();
            db('rpc/admin_set_password', { method: 'POST', body: { p_email: email, p_password: pw } })
              .then(function () { showCredentials(email, pw); }, function (er) { toast(friendly(er), true); });
          }
        });
      });
    });
  };
  function genPassword() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    var a = new Uint32Array(14); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (n) { return abc[n % abc.length]; }).join('').replace(/(.{4})(?=.)/g, '$1-');
  }
  function showCredentials(email, pw) {
    var text = 'NEWSHUB.MY admin\nSign in: ' + location.origin + '/admin/\nEmail: ' + email + '\nTemporary password: ' + pw + '\nYou will be asked to choose your own password.';
    var dlg = modal('Account ready', '<div class="form"><p>Send these details to <b>' + esc(email) + '</b> privately. The temporary password is shown only once.</p>' +
      '<textarea class="textarea code" rows="5" readonly data-cred>' + esc(text) + '</textarea>' +
      '<div class="form__actions"><button class="btn btn--red" type="button" data-copy>Copy</button></div></div>', null);
    $('[data-copy]', dlg.el).addEventListener('click', function () {
      var ta = $('[data-cred]', dlg.el);
      (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(function () { toast('Copied'); }, function () { ta.select(); });
    });
  }

  /* ================================================================ form widgets */
  function field(label, control, hint) {
    return '<div class="field"><label>' + esc(label) + '</label>' + control + (hint ? '<small class="hint">' + esc(hint) + '</small>' : '') + '</div>';
  }
  function check(name, label, on) { return '<label class="switch"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><span>' + esc(label) + '</span></label>'; }

  function imageField(label, name, url, hint) {
    var u = U.safeUrl(url);
    return '<div class="field imgf" data-imgf="' + name + '"><label>' + esc(label) + '</label>' +
      '<input type="hidden" name="' + name + '" value="' + esc(u) + '">' +
      '<div class="imgf__box"><div class="imgf__preview">' + (u ? '<img src="' + esc(u) + '" alt="">' : '<span class="muted small">No image</span>') + '</div>' +
      '<div class="imgf__actions"><label class="btn btn--ghost btn--sm upload"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden>Upload</label>' +
      '<button type="button" class="btn btn--ghost btn--sm" data-url>Use a link</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" data-clear' + (u ? '' : ' hidden') + '>Remove</button></div></div>' +
      (hint ? '<small class="hint">' + esc(hint) + '</small>' : '') + '</div>';
  }
  function bindImageFields(root, folder) {
    $$('[data-imgf]', root).forEach(function (wrap) {
      var input = $('input[type="hidden"]', wrap), prev = $('.imgf__preview', wrap), clear = $('[data-clear]', wrap);
      function set(u) {
        input.value = u || '';
        prev.innerHTML = u ? '<img src="' + esc(u) + '" alt="">' : '<span class="muted small">No image</span>';
        clear.hidden = !u;
      }
      $('input[type="file"]', wrap).addEventListener('change', function (e) {
        var file = e.target.files[0]; e.target.value = '';
        var err = checkImage(file, 5); if (err) { toast(err, true); return; }
        prev.innerHTML = '<span class="muted small">Uploading…</span>';
        upload(file, folder).then(set, function (er) { set(input.value); toast(friendly(er), true); });
      });
      $('[data-url]', wrap).addEventListener('click', function () {
        var u = prompt('Paste an image link (https://…)', input.value || 'https://');
        if (u === null) return;
        u = U.safeUrl(u.trim());
        if (!/^https:/.test(u)) { toast('Use an https:// image link.', true); return; }
        set(u);
      });
      clear.addEventListener('click', function () { set(''); });
    });
  }

  /* Rich text editor: formatting toolbar over a contenteditable area, with an HTML view. */
  function richEditor(name, html) {
    var tools = [['h2', 'H2', 'Heading'], ['h3', 'H3', 'Subheading'], ['p', '¶', 'Paragraph'], ['bold', '<b>B</b>', 'Bold'], ['italic', '<i>I</i>', 'Italic'],
      ['ul', '• List', 'Bulleted list'], ['ol', '1. List', 'Numbered list'], ['quote', '❝', 'Quote'], ['link', '🔗', 'Link'], ['image', '🖼', 'Insert image'], ['clear', '⌫', 'Clear formatting']];
    return '<div class="rte" data-rte="' + name + '"><div class="rte__bar" role="toolbar" aria-label="Formatting">' + tools.map(function (t) {
      return '<button type="button" data-cmd="' + t[0] + '" title="' + t[2] + '" aria-label="' + t[2] + '">' + t[1] + '</button>';
    }).join('') + '<span class="rte__sp"></span><button type="button" data-cmd="html" title="Edit HTML" aria-pressed="false">&lt;/&gt;</button></div>' +
      '<div class="rte__area prose" contenteditable="true" role="textbox" aria-multiline="true">' + U.sanitizeHtml(html) + '</div>' +
      '<textarea class="rte__src textarea code" hidden spellcheck="false"></textarea><input type="file" accept="image/*" hidden data-rte-img></div>';
  }
  function bindEditors(root) {
    $$('[data-rte]', root).forEach(function (wrap) {
      var area = $('.rte__area', wrap), src = $('.rte__src', wrap), fileIn = $('[data-rte-img]', wrap);
      function exec(cmd, val) { area.focus(); document.execCommand(cmd, false, val); }
      if (!area.innerHTML.trim()) area.innerHTML = '<p><br></p>';
      area.addEventListener('focus', function () { try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ } });
      $('.rte__bar', wrap).addEventListener('mousedown', function (e) { if (e.target.closest('[data-cmd]')) e.preventDefault(); });
      $('.rte__bar', wrap).addEventListener('click', function (e) {
        var b = e.target.closest('[data-cmd]'); if (!b) return;
        var c = b.dataset.cmd;
        if (c === 'html') {
          var on = src.hidden;
          if (on) { src.value = U.sanitizeHtml(area.innerHTML); } else { area.innerHTML = U.sanitizeHtml(src.value); }
          src.hidden = !on; area.hidden = on; b.setAttribute('aria-pressed', String(on));
          $$('[data-cmd]:not([data-cmd="html"])', wrap).forEach(function (x) { x.disabled = on; });
          return;
        }
        if (c === 'h2' || c === 'h3' || c === 'p') exec('formatBlock', '<' + c + '>');
        else if (c === 'quote') exec('formatBlock', '<blockquote>');
        else if (c === 'bold' || c === 'italic') exec(c);
        else if (c === 'ul') exec('insertUnorderedList');
        else if (c === 'ol') exec('insertOrderedList');
        else if (c === 'clear') { exec('removeFormat'); exec('formatBlock', '<p>'); }
        else if (c === 'link') {
          var u = prompt('Link address (https://…, mailto: or a page like about.html)', 'https://');
          if (u) exec('createLink', u.trim());
        } else if (c === 'image') fileIn.click();
      });
      fileIn.addEventListener('change', function () {
        var file = fileIn.files[0]; fileIn.value = '';
        var err = checkImage(file, 5); if (err) { toast(err, true); return; }
        toast('Uploading image…');
        upload(file, 'stories').then(function (u) { exec('insertHTML', '<p><img src="' + esc(u) + '" alt=""></p>'); }, function (er) { toast(friendly(er), true); });
      });
      area.addEventListener('paste', function (e) {
        var html = e.clipboardData && e.clipboardData.getData('text/html');
        var text = e.clipboardData && e.clipboardData.getData('text/plain');
        e.preventDefault();
        if (html) exec('insertHTML', U.sanitizeHtml(html));
        else if (text) exec('insertHTML', text.split(/\n{2,}/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''));
      });
    });
  }
  function getEditor(form, name) {
    var wrap = $('[data-rte="' + name + '"]', form);
    var src = $('.rte__src', wrap);
    return src.hidden ? $('.rte__area', wrap).innerHTML : src.value;
  }

  /* Modal sheet (full-screen on phones). onSave returns a promise; resolves → close + refresh. */
  function modal(title, body, onSave, saveLabel) {
    var el = document.createElement('div');
    el.className = 'sheet';
    el.innerHTML = '<div class="sheet__scrim" data-close></div><div class="sheet__panel" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<header class="sheet__head"><button type="button" class="icon-sm" data-close aria-label="Close">✕</button><h2>' + esc(title) + '</h2>' +
      (onSave ? '<button type="button" class="btn btn--red btn--sm" data-save>' + esc(saveLabel || 'Save') + '</button>' : '<span></span>') + '</header>' +
      '<div class="sheet__body">' + body + '</div></div>';
    document.body.appendChild(el);
    document.body.classList.add('no-scroll');
    requestAnimationFrame(function () { el.classList.add('is-open'); });
    var dirty = false;
    el.addEventListener('input', function () { dirty = true; });
    function close(force) {
      if (!force && dirty && onSave && !confirm('Discard your changes?')) return;
      el.classList.remove('is-open'); document.body.classList.remove('no-scroll');
      setTimeout(function () { el.remove(); }, 220);
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    $$('[data-close]', el).forEach(function (b) { b.addEventListener('click', function () { close(); }); });
    var form = $('[data-form]', el);
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
    var saveBtn = $('[data-save]', el);
    function save() {
      setBusy(saveBtn, true);
      Promise.resolve().then(function () { return onSave(form, saveBtn); })
        .then(function () { toast('Saved — live on the site within about a minute'); close(true); route(); },
          function (er) { if (er) toast(friendly(er), true); })
        .finally(function () { setBusy(saveBtn, false); });
    }
    if (saveBtn) saveBtn.addEventListener('click', save);
    var first = $('input:not([type="hidden"]), textarea, select', el); if (first) setTimeout(function () { first.focus(); }, 60);
    return { el: el, close: close };
  }

  function confirmDo(question, action, done) {
    if (!confirm(question)) return;
    action().then(function () { toast(done); route(); }, function (er) { toast(friendly(er), true); });
  }

  /* ================================================================ theme + boot */
  function bindTheme() {
    var btn = $('[data-theme-toggle]');
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      U.store.set('nh-theme', next);
    });
  }

  function boot() {
    bindAuth();
    bindTheme();
    document.addEventListener('click', function (e) { if (e.target.closest('[data-signout]') && !e.target.closest('[data-outlet]')) signOut(); });
    window.addEventListener('hashchange', route);
    var h = consumeHash();
    if (h && h.error) { showAuth('signin', h.error); return; }
    if (h && h.type === 'recovery') { showAuth('newpass'); return; }
    if (!session) { showAuth('signin'); return; }
    if (location.hash === '' || /access_token/.test(location.hash)) history.replaceState(null, '', location.pathname + '#dashboard');
    enter().catch(function (err) { if (!err || !err.handled) showAuth('signin', friendly(err)); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
