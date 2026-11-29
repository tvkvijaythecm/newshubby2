/** RSS 2.0 feed. Items link to the ORIGINAL publisher article and credit the source. */
import { listArticles } from '../services/repository.js';
import { escapeXml } from '../utils/text.js';
import { SECURITY_HEADERS } from '../utils/http.js';
import { CATEGORY_SLUGS } from '../services/categoriser.js';

export async function handleRss(env, url) {
  const site = env.SITE_URL || 'https://newshub.my';
  const cat = url.searchParams.get('category');
  const category = CATEGORY_SLUGS.includes(cat) ? cat : null;
  const { articles } = await listArticles(env.DB, { page: 1, limit: 40, category, sort: 'desc' });
  const items = articles.map((a) => `
    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(a.original_url)}</link>
      <guid isPermaLink="false">${escapeXml(a.id)}</guid>
      <pubDate>${new Date(a.published_at).toUTCString()}</pubDate>
      <category>${escapeXml(a.category)}</category>
      <source url="${escapeXml(a.original_url)}">${escapeXml(a.source)}</source>
      <description>${escapeXml(`${a.excerpt} — Source: ${a.source}`)}</description>
    </item>`).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>NEWSHUB.MY${category ? ` — ${escapeXml(category)}` : ''}</title>
    <link>${escapeXml(site)}</link>
    <atom:link href="${escapeXml(`${site}/rss.xml${category ? `?category=${category}` : ''}`)}" rel="self" type="application/rss+xml"/>
    <description>THE HUB OF LOCAL NEWS — aggregated headlines from Malaysian publishers. Each item links to the original article.</description>
    <language>en-MY</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}
  </channel>
</rss>`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...SECURITY_HEADERS },
  });
}
