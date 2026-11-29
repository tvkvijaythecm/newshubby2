/**
 * Allow-listed upstream publishers.
 * The aggregator ONLY fetches from the endpoints listed here (restricted upstream URLs).
 * To add a publisher, add an entry and confirm you have permission to use its feed.
 */
export const SOURCES = [
  {
    slug: 'lowyat',
    name: 'Lowyat.NET',
    homepage: 'https://www.lowyat.net',
    endpoint: 'https://www.lowyat.net/wp-json/wp/v2/posts',
    hosts: ['www.lowyat.net', 'lowyat.net'],
    defaultLanguage: 'en',
    defaultCategory: 'technology',
  },
  {
    slug: 'soyacincau',
    name: 'SoyaCincau',
    homepage: 'https://soyacincau.com',
    endpoint: 'https://soyacincau.com/wp-json/wp/v2/posts',
    hosts: ['soyacincau.com', 'www.soyacincau.com'],
    defaultLanguage: 'en',
    defaultCategory: 'technology',
  },
  {
    slug: 'wiser',
    name: 'Wiser.my',
    homepage: 'https://wiser.my',
    endpoint: 'https://wiser.my/wp-json/wp/v2/posts',
    hosts: ['wiser.my', 'www.wiser.my'],
    defaultLanguage: 'en',
    defaultCategory: 'technology',
  },
  {
    slug: 'klgadgetguy',
    name: 'KL Gadget Guy',
    homepage: 'https://klgadgetguy.com',
    endpoint: 'https://klgadgetguy.com/wp-json/wp/v2/posts',
    hosts: ['klgadgetguy.com', 'www.klgadgetguy.com'],
    defaultLanguage: 'en',
    defaultCategory: 'gadgets',
  },
  {
    slug: 'zinggadget',
    name: 'Zing Gadget',
    homepage: 'https://zinggadget.com',
    endpoint: 'https://zinggadget.com/wp-json/wp/v2/posts',
    hosts: ['zinggadget.com', 'www.zinggadget.com'],
    defaultLanguage: 'en',
    defaultCategory: 'gadgets',
  },
];

export const SOURCE_SLUGS = SOURCES.map((s) => s.slug);

export function getSource(slug) {
  return SOURCES.find((s) => s.slug === slug) || null;
}

/** True if url is https and belongs to the publisher's own host list. */
export function isPublisherUrl(source, url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && source.hosts.includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}
