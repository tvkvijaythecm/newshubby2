/** D1 data access. All queries are parameterised. */
import { SOURCES } from './sources.js';

const COLS = `id, source_slug, title, excerpt, image, source_name, author, category, language,
  published_at, updated_at, original_url, is_original, is_breaking, verified_at, tags`;

export function rowToArticle(r) {
  let tags = [];
  try { tags = JSON.parse(r.tags || '[]'); } catch { /* ignore */ }
  const out = {
    id: r.id,
    title: r.title,
    excerpt: r.excerpt,
    image: r.image || null,
    source: r.source_name,
    source_slug: r.source_slug,
    author: r.author || null,
    category: r.category,
    language: r.language,
    published_at: r.published_at,
    updated_at: r.updated_at,
    original_url: r.original_url,
    type: r.is_original ? 'original' : 'aggregated',
    breaking: Boolean(r.is_breaking && r.verified_at),
    tags: tags.slice(0, 8),
  };
  if (r.preview !== undefined) {
    try { out.preview = JSON.parse(r.preview || '[]'); } catch { out.preview = []; }
    if (!Array.isArray(out.preview)) out.preview = [];
  }
  return out;
}

export function klDay(date = new Date(), offsetDays = 0) {
  return new Date(date.getTime() + 8 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);
}

function escapeLike(s) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Filtered, paginated listing. */
export async function listArticles(db, q) {
  const where = ['hidden = 0'];
  const args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `?${args.length}`)); };
  if (q.category) add('category = ?', q.category);
  if (q.source) add('source_slug = ?', q.source);
  if (q.language) add('language = ?', q.language);
  if (q.from) add('published_at >= ?', q.from);
  if (q.to) add('published_at <= ?', q.to);
  if (q.q) {
    args.push(`%${escapeLike(q.q)}%`);
    const n = args.length;
    where.push(`(title LIKE ?${n} ESCAPE '\\' OR excerpt LIKE ?${n} ESCAPE '\\' OR tags LIKE ?${n} ESCAPE '\\')`);
  }
  const whereSql = where.join(' AND ');
  const order = q.sort === 'asc' ? 'ASC' : 'DESC';
  const offset = (q.page - 1) * q.limit;

  const [countRow, rows] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n FROM articles WHERE ${whereSql}`).bind(...args),
    db.prepare(`SELECT ${COLS} FROM articles WHERE ${whereSql} ORDER BY published_at ${order}, id ${order}
      LIMIT ?${args.length + 1} OFFSET ?${args.length + 2}`).bind(...args, q.limit, offset),
  ]);
  return {
    total: countRow.results?.[0]?.n ?? 0,
    articles: (rows.results || []).map(rowToArticle),
  };
}

export async function getArticle(db, id) {
  const row = await db.prepare(`SELECT ${COLS}, preview FROM articles WHERE id = ?1 AND hidden = 0`).bind(id).first();
  return row ? rowToArticle(row) : null;
}

export async function relatedArticles(db, article, limit = 6) {
  const { results } = await db.prepare(`SELECT ${COLS} FROM articles
    WHERE hidden = 0 AND category = ?1 AND id != ?2 ORDER BY published_at DESC LIMIT ?3`)
    .bind(article.category, article.id, limit).all();
  return (results || []).map(rowToArticle);
}

/** Most-read over the last N days, from first-party page-view analytics. */
export async function trendingArticles(db, { days = 2, limit = 10, now = new Date() } = {}) {
  const since = klDay(now, -(days - 1));
  const { results } = await db.prepare(`SELECT ${COLS.split(',').map((c) => `a.${c.trim()}`).join(', ')},
      SUM(v.views) AS score
    FROM article_views v JOIN articles a ON a.id = v.article_id
    WHERE v.day >= ?1 AND a.hidden = 0
    GROUP BY a.id ORDER BY score DESC, a.published_at DESC LIMIT ?2`).bind(since, limit).all();
  return (results || []).map((r) => ({ ...rowToArticle(r), views: r.score }));
}

export async function breakingArticles(db, now = new Date()) {
  const since = new Date(now.getTime() - 12 * 3600_000).toISOString();
  const { results } = await db.prepare(`SELECT ${COLS} FROM articles
    WHERE hidden = 0 AND is_breaking = 1 AND verified_at IS NOT NULL AND published_at >= ?1
    ORDER BY published_at DESC LIMIT 5`).bind(since).all();
  return (results || []).map(rowToArticle);
}

export async function recordView(db, id, now = new Date()) {
  const exists = await db.prepare('SELECT 1 AS ok FROM articles WHERE id = ?1 AND hidden = 0').bind(id).first();
  if (!exists) return false;
  await db.prepare(`INSERT INTO article_views (article_id, day, views) VALUES (?1, ?2, 1)
    ON CONFLICT(article_id, day) DO UPDATE SET views = views + 1`).bind(id, klDay(now)).run();
  return true;
}

export async function sourceDirectory(db) {
  const [statusRes, countRes] = await db.batch([
    db.prepare('SELECT * FROM source_status'),
    db.prepare('SELECT source_slug, COUNT(*) AS n, MAX(published_at) AS latest FROM articles WHERE hidden = 0 GROUP BY source_slug'),
  ]);
  const status = Object.fromEntries((statusRes.results || []).map((r) => [r.slug, r]));
  const counts = Object.fromEntries((countRes.results || []).map((r) => [r.source_slug, r]));
  return SOURCES.map((s) => ({
    slug: s.slug,
    name: s.name,
    homepage: s.homepage,
    status: status[s.slug]?.state || 'unknown',
    last_success_at: status[s.slug]?.last_success_at || null,
    last_attempt_at: status[s.slug]?.last_attempt_at || null,
    articles: counts[s.slug]?.n || 0,
    latest_article_at: counts[s.slug]?.latest || null,
  }));
}

export async function lastSync(db) {
  return db.prepare('SELECT started_at, finished_at, ok_sources, failed_sources, items FROM sync_runs ORDER BY id DESC LIMIT 1').first();
}
