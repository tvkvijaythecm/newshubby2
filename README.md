# NEWSHUB.MY — THE HUB OF LOCAL NEWS

A Malaysian digital news aggregation portal: a static HTML/CSS/vanilla JS frontend, and a REST API on a Cloudflare Worker backed by **D1** (articles), **KV** (cache) and **Cron Triggers** (feed sync every 10 minutes).

Stories come from the public WordPress REST APIs of Lowyat.NET, SoyaCincau, Wiser.my, KL Gadget Guy and Zing Gadget. Only the **headline, a short excerpt, a reading preview (the opening paragraphs, capped at ~200 words), the image URL and metadata** are stored, and every story links to the original article for the rest.

---

## 1. Quick start (no Cloudflare account needed)

```bash
npm install          # Node.js 22.5+ (uses the built-in node:sqlite for the local database)
npm run preview      # http://localhost:8787
```

`npm run preview` runs the real Worker code with a local SQLite database. It pulls the live publisher feeds when it starts and again every 10 minutes. The console shows the result for each source.

You can also open `public/index.html` straight from disk. Without the API, the site goes into **preview mode**: it shows a yellow banner and grey demo cards labelled **DEMO**. No made-up news is ever shown.

## 2. Tests

```bash
npm test
```

There are 19 tests for normalisation, language detection, categorisation, de-duplication, retries and backoff, and the "never retry 403" rule. They also check **partial upstream failure** (HTTP 500, timeout and 403 on different sources), the circuit breaker, every API route and filter, validation errors, trending from page views, **stale KV fallback when D1 is down**, RSS, forms and admin authentication.

## 3. Deploy to Cloudflare

```bash
npx wrangler login
npx wrangler d1 create newshub                 # copy the database_id into wrangler.toml
npx wrangler kv namespace create CACHE         # copy the id into wrangler.toml
npm run db:migrate:remote                      # applies everything in migrations/
npx wrangler secret put ADMIN_TOKEN            # long random string, for POST /api/admin/sync
npm run deploy                                 # minifies public/ -> dist/, then wrangler deploy
```

Then, in the Cloudflare dashboard:

1. Add the custom domain `newshub.my` under **Workers → newshub-my → Settings → Domains & Routes**.
2. Trigger the first sync, or wait up to 10 minutes for the cron:
   ```bash
   curl -X POST https://newshub.my/api/admin/sync -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
3. Check `https://newshub.my/api/health`.

For local development with the real Cloudflare runtime, run `npm run db:migrate:local`, then `npm run dev`. Trigger the cron with `curl "http://localhost:8787/__scheduled?cron=*/10+*+*+*+*"`.

## 3b. Deploy to Vercel (alternative)

Import the repository in Vercel; `vercel.json` sets everything up, so no project settings are needed.

- `npm run build` produces the static site in `dist/`.
- `api/index.js` runs the same API code as a Vercel Function. `/api/*` and `/rss.xml` are rewritten to it.
- Vercel has no D1, KV or Cron, so each function instance keeps an **in-memory** database and syncs the publisher feeds itself: on its first request (about 4 s), then whenever the data is over 10 minutes old. Vercel's CDN caches API responses for 2 minutes, so most visitors never wait.
- What does **not** last on Vercel: page views (Trending falls back to most recent), newsletter sign-ups are lost when an instance shuts down. Form submissions are safe: they are saved to Supabase and appear in the admin panel under **Requests**.
- Optional environment variables: `ADMIN_TOKEN`, `SITE_URL`, `CORS_ORIGIN`, `API_RATE_LIMIT`.

## 3c. Admin panel (`/admin/`)

Content managed without code changes, stored in Supabase (project `newshub`, Singapore):

| Section | What it does |
|---|---|
| Traffic | Page views, visitors, top pages, referrers, devices and countries (anonymous daily totals) |
| Requests | Messages, corrections, content reports and content removal requests from the site; reply by email, mark in review or done. A red count shows new ones |
| Headlines | Write NEWSHUB.MY stories, or choose a story from the feed and pin it; reorder, publish, mark Breaking |
| Ads | Image banners (with optional mobile image) or ad-network HTML per slot — header 234×60, leaderboard 970×90, box 300×250 — with start/end dates |
| Pages | Rich-text editing of About Us, Contact Us, Editorial Policy, Corrections Policy, Advertise With Us, Privacy Policy, Terms of Use, Copyright & Takedown Policy |
| Site settings | Footer About text, copyright line, footer note, contact email, social links |
| App icon | Upload a square image; 512/192/180/32 px PNGs are generated for the browser tab, home screen and installed app |
| My profile / Admins | Name, photo, password, sign out; owners create admins with a temporary password, reset passwords and remove admins |

How it fits together:
- Public pages call `GET /api/site` (settings + live ads) and `GET /api/site/pages/:slug`; custom headlines are merged into `/api/news` and `/api/news/latest`; NEWSHUB stories are served at `/api/news/nh-<id>`.
- HTML ads are served from `/api/ad-frame/:id` inside a sandboxed iframe, so ad code cannot touch the site.
- `POST /api/track` counts anonymous page views (bots and automated browsers are skipped).
- Security is enforced in the database with Row Level Security: anyone can read published content; only signed-in admins on the `admin_users` list can change anything; sign-ups from other emails are rejected.
- Changes appear on the live site within about a minute (short caches).
- The Supabase URL and publishable key are public by design and live in `src/services/cms.js` and `public/admin/admin.js`. Override the server side with `SUPABASE_URL` / `SUPABASE_KEY`.

**Phones:** the site has an app-style layout (bottom tab bar, compact sticky header) and is an installable PWA (`/sw.js` keeps recent news readable offline; the manifest is served from `/api/site/manifest.webmanifest` so it uses the uploaded icon).

## 4. API

Every list endpoint returns:

```json
{ "success": true, "total": 150, "page": 1, "limit": 20, "updated_at": "…", "articles": [ { "id": "lowyat-12345", "title": "…", "excerpt": "…", "image": "…", "source": "Lowyat.NET", "source_slug": "lowyat", "author": "…", "category": "technology", "language": "en", "published_at": "…", "original_url": "…", "type": "aggregated" } ] }
```

| Method | Endpoint | Notes |
|---|---|---|
| GET | `/api/news` | Filters: `page`, `limit` (max 50), `category`, `source`, `language` (`en`/`ms`/`zh`), `q`, `from`, `to` (ISO dates), `sort` (`desc`/`asc`) |
| GET | `/api/news/latest` | Also returns `breaking[]` (editor-verified only) |
| GET | `/api/news/{malaysia\|cybercrime\|technology\|gadgets\|telco\|digital-security\|ai\|business}` | Category shortcut |
| GET | `/api/news/trending` | Ranked by first-party page views over the last 48 h (`basis: "page_views"`) |
| GET | `/api/news/sources` | Source directory with feed status and last sync |
| GET | `/api/news/search?q=keyword` | Same filters as `/api/news` |
| GET | `/api/news/:id` | Article plus `related[]`; the article includes `preview[]` (opening paragraphs, plain text) |
| POST | `/api/news/:id/view` | Records a page view (anonymous daily counter) |
| POST | `/api/newsletter` | `{ email, language }` |
| POST | `/api/reports` | `{ type: correction\|report\|takedown\|contact, message, article_id?, name?, email? }` |
| POST | `/api/admin/sync` | Bearer `ADMIN_TOKEN` |
| GET | `/api/health` | DB/KV checks and per-source status |
| GET | `/rss.xml` | RSS 2.0, links to the original articles; `?category=` supported |

Errors use real HTTP status codes (400, 404, 405, 413, 415, 422, 429, 503) and have this shape: `{ "success": false, "error": { "status", "code", "message" }, "request_id" }`.

## 5. How it stays up

- **Sources in parallel:** sources are fetched in parallel with `Promise.allSettled`, so one publisher failing never affects the others.
- **Timeouts and retries:** each request has an 8 s timeout. Failed requests are retried with **exponential backoff plus jitter**, and `Retry-After` is respected.
- **Circuit breaker:** a failing source is backed off for 10 min, then 20, 40 … up to 6 h. Status is stored in `source_status`.
- **Publisher restrictions:** a `401`, `403` or `451` from a publisher is treated as an access restriction. It is never retried or worked around, and the source pauses for 24 h.
- **Cache fallback:** KV keeps a fresh cache (invalidated after each sync) and a 3-day stale copy. If D1 is down, the API serves the stale copy.
- **De-duplication:** duplicates are detected by canonical URL, source + post ID, headline fingerprint and Jaccard headline similarity (≥ 0.8).
- **Rate limiting:** API requests per IP are limited by the Workers Rate Limiting binding, with an in-memory fallback.

## 6. Editorial safeguards

- Aggregated stories are labelled "Aggregated · {Publisher}". Their preview pages use `noindex, follow` and a canonical URL that points to the original article. `NewsArticle` schema is added **only** for `is_original = 1` stories.
- The **Breaking News** label shows only when an editor sets `is_breaking = 1` **and** `verified_at`. Feeds never set it. Example:
  ```bash
  npx wrangler d1 execute newshub --remote --command "UPDATE articles SET is_breaking=1, verified_at=datetime('now') WHERE id='lowyat-12345'"
  ```
- A category describes a story's topic, not a legal finding. To fix a category manually, set `category_locked = 1`.
- To hide content after a takedown or correction request, set `hidden = 1`.
- Corrections, reports, content removal (takedown) requests and contact messages are saved to Supabase (`requests` table, see `supabase/requests.sql`) and handled in the admin panel under **Requests**. They are also written to the local `reports` table.

## 7. Before going live: things to fill in

- `public/assets/js/api.js` → `NH.config.social`: add your official social profile URLs. Empty entries are hidden, so no dead icons appear.
- Confirm `editorial@newshub.my` exists, or replace it. Search all files for it.
- Replace the ad placeholders (`.ad-slot`) with your ad provider's tags, and widen the CSP in `public/_headers` for that provider.
- Newsletter sign-ups are saved to the `subscribers` table. Connect your email service to send confirmations and newsletters.
- Confirm with each publisher that your use of their feed is acceptable.

## 8. Project structure

```
public/            static site (index, category, article, search, about, contact, privacy, terms, 404)
  assets/css       style.css · responsive.css · dark-mode.css
  assets/js        api.js (config, utils, API client, demo data) · news.js (templates, pages) · search.js · animations.js · app.js
  assets/fonts     self-hosted Inter, Manrope (SIL OFL), Roboto Slab headlines (Apache 2.0)
  _headers         CSP + security headers for static assets
api/index.js       Vercel Function adapter (in-memory database, self-syncing)
public/admin/      admin panel (Supabase auth + data)
vercel.json        Vercel build, rewrites and headers
src/
  worker.js        router, CORS, logging, cron handler
  routes/          news.js · system.js (health, forms, admin) · feeds.js (RSS)
  services/        aggregator.js · categoriser.js · cache.js · sources.js · repository.js
  utils/           text.js (sanitising, language, dedupe) · http.js · validate.js · ratelimit.js
migrations/        0001_initial.sql · 0002_article_preview.sql
scripts/           dev-server.mjs (local preview) · local-env.mjs (D1/KV stand-ins) · minify.mjs (build)
tests/             api.test.mjs
```

---

Copyright © 2026 NEWSHUB.MY. Third-party news content remains the property of its respective publishers.
