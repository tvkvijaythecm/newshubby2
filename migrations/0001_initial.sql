-- NEWSHUB.MY initial schema (Cloudflare D1 / SQLite)
-- Stores normalised METADATA and short excerpts only. Full third-party articles are never stored.

CREATE TABLE IF NOT EXISTS articles (
  id                TEXT PRIMARY KEY,                 -- "<source_slug>-<post_id>" or "newshub-<n>" for original reporting
  source_slug       TEXT NOT NULL,
  source_post_id    TEXT NOT NULL,
  title             TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 500),
  excerpt           TEXT NOT NULL DEFAULT '' CHECK (length(excerpt) <= 600),
  image             TEXT,
  source_name       TEXT NOT NULL,
  author            TEXT,
  category          TEXT NOT NULL,
  categories        TEXT NOT NULL DEFAULT '[]',      -- JSON array of publisher category names
  tags              TEXT NOT NULL DEFAULT '[]',      -- JSON array of publisher tag names
  language          TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ms', 'zh')),
  published_at      TEXT NOT NULL,                   -- ISO-8601 UTC
  updated_at        TEXT NOT NULL,
  original_url      TEXT NOT NULL,
  canonical_url     TEXT NOT NULL UNIQUE,
  title_fingerprint TEXT NOT NULL,
  fetched_at        TEXT NOT NULL,
  is_original       INTEGER NOT NULL DEFAULT 0 CHECK (is_original IN (0, 1)),  -- 1 = NEWSHUB.MY own reporting
  is_breaking       INTEGER NOT NULL DEFAULT 0 CHECK (is_breaking IN (0, 1)),  -- set by an editor only
  verified_at       TEXT,                                                       -- editor verification timestamp
  category_locked   INTEGER NOT NULL DEFAULT 0 CHECK (category_locked IN (0, 1)),
  hidden            INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),      -- takedown / correction hold
  UNIQUE (source_slug, source_post_id)
);

CREATE INDEX IF NOT EXISTS idx_articles_published ON articles (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_category_published ON articles (category, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_source_published ON articles (source_slug, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_language_published ON articles (language, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_fingerprint ON articles (title_fingerprint);

-- Page-view analytics used for "Trending" (aggregated per article per day, no personal data).
CREATE TABLE IF NOT EXISTS article_views (
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  day        TEXT NOT NULL,                          -- YYYY-MM-DD (Asia/Kuala_Lumpur)
  views      INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (article_id, day)
);
CREATE INDEX IF NOT EXISTS idx_article_views_day ON article_views (day);

-- Upstream availability monitoring.
CREATE TABLE IF NOT EXISTS source_status (
  slug                 TEXT PRIMARY KEY,
  last_attempt_at      TEXT,
  last_success_at      TEXT,
  last_error           TEXT,
  last_http_status     INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  next_attempt_at      TEXT,
  state                TEXT NOT NULL DEFAULT 'unknown' CHECK (state IN ('unknown', 'ok', 'degraded', 'down', 'restricted')),
  last_item_count      INTEGER
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at     TEXT NOT NULL,
  finished_at    TEXT NOT NULL,
  ok_sources     INTEGER NOT NULL,
  failed_sources INTEGER NOT NULL,
  items          INTEGER NOT NULL,
  duplicates     INTEGER NOT NULL,
  detail         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs (started_at DESC);

-- Corrections, content reports, takedown requests and contact messages.
CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL CHECK (type IN ('correction', 'report', 'takedown', 'contact')),
  article_id  TEXT,
  name        TEXT,
  email       TEXT,
  message     TEXT NOT NULL CHECK (length(message) BETWEEN 5 AND 4000),
  created_at  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'rejected'))
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at DESC);

-- Newsletter sign-ups (double opt-in should be completed by your email provider).
CREATE TABLE IF NOT EXISTS subscribers (
  email       TEXT PRIMARY KEY COLLATE NOCASE,
  language    TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ms', 'zh')),
  created_at  TEXT NOT NULL,
  confirmed   INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1))
);
