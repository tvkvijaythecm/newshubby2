/**
 * Tests for the aggregator and REST API, run with `npm test` (node --test).
 * Upstream publishers are replaced by a mock fetch that serves TEST FIXTURES
 * (clearly fake WordPress posts) and simulates failures: HTTP 500, timeouts and 403.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { createEnv } from '../scripts/local-env.mjs';
import { normalisePost, dedupe, syncAll, fetchWithRetry } from '../src/services/aggregator.js';
import { categorise } from '../src/services/categoriser.js';
import { detectLanguage, canonicalUrl, stripHtml, makePreview } from '../src/utils/text.js';
import { getSource } from '../src/services/sources.js';

const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString().replace(/\.\d+Z$/, '');

function wpPost(host, id, title, excerpt, { hours = 1, cats = ['News'], tags = [], img = true } = {}) {
  return {
    id,
    date_gmt: hoursAgo(hours),
    modified_gmt: hoursAgo(hours),
    link: `https://${host}/2026/11/test-fixture-${id}/`,
    title: { rendered: title },
    excerpt: { rendered: `<p>${excerpt}</p>\n` },
    content: { rendered: `<p>${excerpt} This is the opening paragraph of the fixture story with enough words.</p><p>A second paragraph adds more detail for readers of the preview page.</p>` },
    _embedded: {
      author: [{ name: 'Fixture Author' }],
      'wp:featuredmedia': img ? [{ source_url: `https://${host}/wp-content/uploads/fixture-${id}.jpg` }] : [],
      'wp:term': [cats.map((n) => ({ taxonomy: 'category', name: n })), tags.map((n) => ({ taxonomy: 'post_tag', name: n }))],
    },
  };
}

const FIXTURES = {
  'www.lowyat.net': [
    wpPost('www.lowyat.net', 101, 'TEST FIXTURE: Maxis expands 5G coverage to more districts', 'Fixture excerpt about the 5G network &amp; broadband.', { hours: 1, cats: ['Telco'] }),
    wpPost('www.lowyat.net', 102, 'TEST FIXTURE: Police warn of new phishing scam targeting bank users', 'Fixture excerpt about a phishing scam.', { hours: 2 }),
    wpPost('www.lowyat.net', 103, 'TEST FIXTURE: Harga telefon pintar baharu di Malaysia untuk tahun ini', 'Ini adalah petikan ujian yang akan menerangkan harga dan model yang baharu untuk pengguna.', { hours: 3 }),
  ],
  'zinggadget.com': [
    // Same story as lowyat 101 — should be removed by headline similarity.
    wpPost('zinggadget.com', 7, 'TEST FIXTURE: Maxis expands 5G coverage to more districts!', 'Duplicate fixture.', { hours: 0.5 }),
    wpPost('zinggadget.com', 8, 'TEST FIXTURE: 测试新闻 智能手机 新品 发布 马来西亚 市场 价格 公布', '这是一条测试摘要。', { hours: 4 }),
    // Link pointing to a foreign host — must be rejected.
    { ...wpPost('zinggadget.com', 9, 'TEST FIXTURE: bad link', 'x'), link: 'https://evil.example/post' },
  ],
};

function mockFetch(url, opts = {}) {
  const host = new URL(url).hostname;
  if (host === 'soyacincau.com') return Promise.resolve(new Response('fail', { status: 500 }));
  if (host === 'klgadgetguy.com') return Promise.resolve(new Response('forbidden', { status: 403 }));
  if (host === 'wiser.my') {
    return new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  }
  return Promise.resolve(new Response(JSON.stringify(FIXTURES[host] || []), { status: 200, headers: { 'content-type': 'application/json' } }));
}

const ctx = { waitUntil() {}, passThroughOnException() {} };
async function call(env, path, init) {
  const res = await worker.fetch(new Request(`http://localhost${path}`, init), env, ctx);
  const text = await res.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, headers: res.headers, body };
}

async function seeded() {
  const env = await createEnv({ UPSTREAM_TIMEOUT_MS: '100', UPSTREAM_RETRIES: '1', UPSTREAM_BACKOFF_MS: '5', ADMIN_TOKEN: 'test-admin-token-123' });
  const summary = await syncAll(env, { fetchImpl: mockFetch });
  return { env, summary };
}

// ---------- unit ----------

test('stripHtml removes markup and decodes entities', () => {
  assert.equal(stripHtml('<p>Hello &amp; <b>world</b><script>alert(1)</script></p>'), 'Hello & world');
});

test('language detection: en / ms / zh', () => {
  assert.equal(detectLanguage('The new phone is now available in Malaysia for the price of RM999'), 'en');
  assert.equal(detectLanguage('Harga telefon baharu ini akan dijual dengan harga yang lebih rendah untuk pengguna'), 'ms');
  assert.equal(detectLanguage('智能手机新品发布马来西亚市场价格公布'), 'zh');
});

test('categoriser maps topics', () => {
  assert.equal(categorise({ title: 'New phishing scam targets bank users' }).category, 'cybercrime');
  assert.equal(categorise({ title: 'CelcomDigi launches new 5G postpaid plan' }).category, 'telco');
  assert.equal(categorise({ title: 'Something', categories: ['Reviews'] }).category, 'gadgets');
});

test('canonicalUrl strips tracking and trailing slash', () => {
  assert.equal(canonicalUrl('https://WWW.Lowyat.net/2026/a/?utm_source=x#top'), 'https://lowyat.net/2026/a');
});

test('normalisePost extracts fields and rejects foreign links', () => {
  const s = getSource('lowyat');
  const a = normalisePost(FIXTURES['www.lowyat.net'][0], s);
  assert.equal(a.id, 'lowyat-101');
  assert.equal(a.author, 'Fixture Author');
  assert.equal(a.category, 'telco');
  assert.match(a.image, /^https:\/\/www\.lowyat\.net\//);
  assert.ok(!a.excerpt.includes('<'));
  assert.equal(normalisePost({ ...FIXTURES['www.lowyat.net'][0], link: 'https://evil.example/x' }, s), null);
});

test('makePreview keeps opening paragraphs only, capped and cleaned', () => {
  const para = (n) => `<p>Paragraph ${n} ${'word '.repeat(60)}end.</p>`;
  const html = `<figure><img src="x"><figcaption>Photo caption text here</figcaption></figure>${para(1)}<p>Related: something else entirely here</p>${para(2)}${para(3)}${para(4)}<p>The post X appeared first on Y.</p>`;
  const p = makePreview(html);
  assert.ok(p.length >= 3 && p.length <= 4, `got ${p.length} paragraphs`);
  assert.match(p[0], /^Paragraph 1 /);
  assert.ok(!p.some((t) => /caption|Related:|appeared first/.test(t)));
  assert.ok(p.join(' ').split(/\s+/).length <= 200);
  const short = makePreview(html, { maxWords: 100 });
  assert.equal(short.length, 2);
  assert.match(short[1], /…$/);
  assert.deepEqual(makePreview(''), []);
  const zh = makePreview(`<p>${'马来西亚智能手机市场价格公布'.repeat(20)}</p><p>${'第二段内容'.repeat(80)}</p>`);
  assert.ok(zh.join('').length <= 420, `zh preview too long: ${zh.join('').length}`);
  const tweet = makePreview('<p>Opening paragraph of the story, long enough to keep.</p><blockquote class="twitter-tweet"><p>Embedded tweet text that should vanish</p>— Someone</blockquote>');
  assert.deepEqual(tweet, ['Opening paragraph of the story, long enough to keep.']);
  assert.ok(!makePreview('<p>Hello <script>alert(1)</script> world, this is a long enough sentence.</p>')[0].includes('<'));
});

test('dedupe removes same URL and near-identical headlines', () => {
  const base = { canonical_url: 'https://a.com/x', title_fingerprint: 'a b', title: 'Maxis expands 5G coverage to more districts', id: 'lowyat-1', source_slug: 'lowyat' };
  const { kept, removed } = dedupe([
    base,
    { ...base, id: 'zing-2', canonical_url: 'https://b.com/y', title: 'Maxis expands 5G coverage to more districts!', title_fingerprint: 'zz' },
    { ...base, id: 'zing-3', canonical_url: 'https://a.com/x', title: 'Other', title_fingerprint: 'q' },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(removed, 2);
});

test('fetchWithRetry retries 5xx then succeeds', async () => {
  let n = 0;
  const f = async () => (++n < 3 ? new Response('x', { status: 503 }) : new Response('[]', { status: 200 }));
  const res = await fetchWithRetry('https://x.test', { fetchImpl: f, retries: 3, baseDelayMs: 1 });
  assert.equal(res.status, 200);
  assert.equal(n, 3);
});

test('fetchWithRetry never retries 403 (respects publisher restrictions)', async () => {
  let n = 0;
  const f = async () => { n++; return new Response('x', { status: 403 }); };
  await assert.rejects(fetchWithRetry('https://x.test', { fetchImpl: f, retries: 3, baseDelayMs: 1 }));
  assert.equal(n, 1);
});

// ---------- sync + partial failure ----------

test('sync survives partial upstream failure and records source status', async () => {
  const { env, summary } = await seeded();
  assert.equal(summary.sources.lowyat.ok, true);
  assert.equal(summary.sources.zinggadget.ok, true);
  assert.equal(summary.sources.soyacincau.ok, false);
  assert.equal(summary.sources.wiser.ok, false);
  assert.equal(summary.sources.klgadgetguy.ok, false);
  assert.equal(summary.duplicates_removed, 1);
  assert.equal(summary.inserted_or_updated, 4);

  const st = await env.DB.prepare('SELECT slug, state FROM source_status ORDER BY slug').all();
  const map = Object.fromEntries(st.results.map((r) => [r.slug, r.state]));
  assert.equal(map.klgadgetguy, 'restricted');
  assert.equal(map.soyacincau, 'degraded');
  assert.equal(map.lowyat, 'ok');

  // Circuit breaker: failed sources are skipped on the next immediate run.
  const again = await syncAll(env, { fetchImpl: mockFetch });
  assert.deepEqual(again.skipped.sort(), ['klgadgetguy', 'soyacincau', 'wiser']);
  assert.equal(again.duplicates_removed, 1, 're-sync should not create duplicates');
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM articles').first('n');
  assert.equal(count, 4);
});

// ---------- API ----------

test('GET /api/news returns the documented envelope', async () => {
  const { env } = await seeded();
  const r = await call(env, '/api/news?page=1&limit=2');
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.total, 4);
  assert.equal(r.body.page, 1);
  assert.equal(r.body.limit, 2);
  assert.equal(r.body.articles.length, 2);
  const a = r.body.articles[0];
  for (const k of ['id', 'title', 'excerpt', 'image', 'source', 'source_slug', 'author', 'category', 'language', 'published_at', 'original_url']) {
    assert.ok(k in a, `missing ${k}`);
  }
  assert.ok(r.body.articles[0].published_at >= r.body.articles[1].published_at, 'sorted desc');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('filters: source, language, category, route aliases', async () => {
  const { env } = await seeded();
  assert.equal((await call(env, '/api/news?source=lowyat')).body.total, 3);
  assert.equal((await call(env, '/api/news?language=ms')).body.articles[0].id, 'lowyat-103');
  assert.equal((await call(env, '/api/news?language=zh')).body.articles[0].id, 'zinggadget-8');
  assert.equal((await call(env, '/api/news/telco')).body.articles[0].id, 'lowyat-101');
  assert.equal((await call(env, '/api/news?category=cybercrime')).body.articles[0].id, 'lowyat-102');
  assert.equal((await call(env, '/api/news/cybercrime')).body.total, 1);
  assert.equal((await call(env, '/api/news?source=soyacincau&language=en')).body.total, 0);
  assert.equal((await call(env, '/api/news/latest')).body.articles.length, 4);
  assert.equal((await call(env, '/api/news?sort=asc')).body.articles[0].id, 'zinggadget-8');
});

test('date range filtering', async () => {
  const { env } = await seeded();
  const from = new Date(Date.now() - 2.5 * 3600_000).toISOString();
  const r = await call(env, `/api/news?from=${encodeURIComponent(from)}`);
  assert.equal(r.body.total, 2);
});

test('search + validation errors', async () => {
  const { env } = await seeded();
  const s = await call(env, '/api/news/search?q=phishing');
  assert.equal(s.body.total, 1);
  assert.equal(s.body.query, 'phishing');
  assert.equal((await call(env, '/api/news/search?q=100%25')).status, 200); // LIKE wildcards are escaped
  assert.equal((await call(env, '/api/news/search')).status, 400);
  const bad = await call(env, '/api/news?limit=500');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.success, false);
  assert.equal(bad.body.error.code, 'invalid_parameter');
  assert.equal((await call(env, '/api/news?category=nope')).status, 400);
  assert.equal((await call(env, '/api/news?source=evil')).status, 400);
  assert.equal((await call(env, '/api/news?from=yesterday')).status, 400);
  assert.equal((await call(env, '/api/unknown')).status, 404);
  assert.equal((await call(env, '/api/news', { method: 'DELETE' })).status, 405);
});

test('GET /api/news/:id with related, 404 for unknown', async () => {
  const { env } = await seeded();
  const r = await call(env, '/api/news/lowyat-101');
  assert.equal(r.status, 200);
  assert.equal(r.body.article.type, 'aggregated');
  assert.equal(r.body.article.preview.length, 2);
  assert.match(r.body.article.preview[1], /^A second paragraph/);
  assert.ok(Array.isArray(r.body.related));
  assert.equal((await call(env, '/api/news/lowyat-999')).status, 404);
});

test('trending is based on recorded page views', async () => {
  const { env } = await seeded();
  for (let i = 0; i < 3; i++) await call(env, '/api/news/lowyat-102/view', { method: 'POST' });
  await call(env, '/api/news/lowyat-101/view', { method: 'POST' });
  assert.equal((await call(env, '/api/news/nope-1/view', { method: 'POST' })).status, 404);
  const t = await call(env, '/api/news/trending');
  assert.equal(t.body.basis, 'page_views');
  assert.equal(t.body.articles[0].id, 'lowyat-102');
  assert.equal(t.body.articles[0].views, 3);
});

test('sources + health report availability', async () => {
  const { env } = await seeded();
  const s = await call(env, '/api/news/sources');
  assert.equal(s.body.sources.length, 5);
  assert.ok(s.body.last_sync);
  const h = await call(env, '/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.status, 'degraded');
  assert.equal(h.body.checks.database, 'ok');
});

test('KV cache hit, then stale fallback when D1 is down', async () => {
  const { env } = await seeded();
  const first = await call(env, '/api/news?limit=3');
  assert.equal(first.headers.get('x-cache'), 'MISS');
  assert.equal((await call(env, '/api/news?limit=3')).headers.get('x-cache'), 'HIT');
  for (const k of [...env.CACHE.store.keys()]) if (k.startsWith('fresh:')) env.CACHE.store.delete(k);
  env.DB.prepare = () => { throw new Error('D1 unavailable'); };
  env.DB.batch = async () => { throw new Error('D1 unavailable'); };
  const stale = await call(env, '/api/news?limit=3');
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get('x-cache'), 'STALE');
  assert.equal(stale.body.stale, true);
  const none = await call(env, '/api/news?limit=4');
  assert.equal(none.status, 503);
  assert.equal(none.body.error.code, 'service_unavailable');
});

test('rss feed links to original publishers', async () => {
  const { env } = await seeded();
  const r = await call(env, '/rss.xml');
  assert.equal(r.status, 200);
  assert.match(r.body, /<link>https:\/\/www\.lowyat\.net\//);
  assert.match(r.body, /<source url=/);
});

test('newsletter, reports and admin sync auth', async () => {
  const { env } = await seeded();
  const post = (p, body, headers = {}) => call(env, p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  assert.equal((await post('/api/newsletter', { email: 'reader@example.com' })).status, 201);
  assert.equal((await post('/api/newsletter', { email: 'not-an-email' })).status, 422);
  assert.equal((await post('/api/reports', { type: 'correction', article_id: 'lowyat-101', message: 'The headline has a typo.' })).status, 201);
  assert.equal((await post('/api/reports', { type: 'hack', message: 'xxxxxx' })).status, 422);
  assert.equal((await post('/api/admin/sync', {})).status, 401);
  assert.equal((await post('/api/admin/sync', {}, { authorization: 'Bearer wrong' })).status, 401);
});

test('form submissions are saved to the CMS, and fail loudly when it is down', async () => {
  const sent = [];
  const okCms = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response(null, { status: 204 }); };
  const env = await createEnv({ CMS_DISABLED: '0', CMS_FETCH: okCms });
  const post = (body) => call(env, '/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const ok = await post({ type: 'takedown', article_id: 'lowyat-101', name: 'A Person', email: 'a@example.com', message: 'Please remove this.' });
  assert.equal(ok.status, 201);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /\/rest\/v1\/rpc\/submit_request$/);
  assert.deepEqual(sent[0].body, { p_type: 'takedown', p_message: 'Please remove this.', p_name: 'A Person', p_email: 'a@example.com', p_article_id: 'lowyat-101' });

  assert.equal((await post({ type: 'hack', message: 'xxxxxx' })).status, 422);
  assert.equal(sent.length, 1, 'invalid submissions never reach the CMS');

  env.CMS_FETCH = async () => new Response('{}', { status: 500 });
  const down = await post({ type: 'contact', email: 'b@example.com', message: 'Hello there' });
  assert.equal(down.status, 503);
  assert.equal(down.body.error.code, 'service_unavailable');
});
