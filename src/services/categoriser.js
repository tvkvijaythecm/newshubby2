/**
 * Intelligent categorisation using publisher metadata + keyword matching.
 *
 * Important editorial rule: categorisation describes the TOPIC of a story only.
 * Placing a story in "cybercrime" never asserts that a crime has been proven;
 * the original headline and publisher attribution are always shown unchanged.
 */

export const CATEGORIES = {
  malaysia: { label: 'Malaysia', ms: 'Malaysia', zh: '马来西亚' },
  cybercrime: { label: 'Cybercrime & Scams', ms: 'Jenayah Siber', zh: '网络犯罪' },
  technology: { label: 'Technology', ms: 'Teknologi', zh: '科技' },
  gadgets: { label: 'Gadgets & Reviews', ms: 'Gajet', zh: '数码产品' },
  telco: { label: 'Telecommunications', ms: 'Telekomunikasi', zh: '电信' },
  'digital-security': { label: 'Digital Security', ms: 'Keselamatan Digital', zh: '数字安全' },
  ai: { label: 'Artificial Intelligence', ms: 'Kecerdasan Buatan', zh: '人工智能' },
  business: { label: 'Business & Digital Economy', ms: 'Perniagaan', zh: '商业' },
};

export const CATEGORY_SLUGS = Object.keys(CATEGORIES);

// Order matters: more specific categories first.
const RULES = [
  {
    slug: 'cybercrime',
    weight: 3,
    words: [
      'scam', 'scams', 'scammer', 'scammers', 'phishing', 'identity theft', 'data breach', 'breach',
      'fraud', 'fraudster', 'hijack', 'hijacked', 'account takeover', 'macau scam', 'love scam',
      'investment scam', 'mule account', 'ransomware', 'leaked data', 'data leak', 'penipuan',
      'sindiket', 'ccid', 'nsrc', 'cybercrime', 'cyber crime', 'cyber fraud', 'impersonat',
      '诈骗', '骗局',
    ],
  },
  {
    slug: 'digital-security',
    weight: 2,
    words: [
      'security', 'cybersecurity', 'malware', 'vulnerability', 'patch', 'zero-day', 'zero day', '2fa',
      'two-factor', 'mfa', 'password', 'encryption', 'privacy', 'spyware', 'antivirus', 'cve',
      'cybersecurity malaysia', 'nacsa', 'keselamatan siber', 'passkey', 'exploit',
    ],
  },
  {
    slug: 'telco',
    weight: 2,
    words: [
      'maxis', 'celcomdigi', 'celcom', 'digi', 'u mobile', 'umobile', 'yes 5g', 'yes4g', 'unifi',
      'tm ', 'telekom malaysia', 'time internet', 'time dotcom', 'redone', 'tune talk', 'xox',
      '5g', '4g', 'lte', 'broadband', 'fibre', 'fiber', 'mobile plan', 'prepaid', 'postpaid',
      'dnb', 'digital nasional', 'mcmc', 'spectrum', 'roaming', 'esim', 'telco',
    ],
  },
  {
    slug: 'ai',
    weight: 2,
    words: [
      'artificial intelligence', ' ai ', 'ai-', 'generative ai', 'chatgpt', 'openai', 'gemini',
      'copilot', 'llm', 'machine learning', 'claude', 'deepseek', 'kecerdasan buatan', '人工智能',
    ],
  },
  {
    slug: 'gadgets',
    weight: 1,
    words: [
      'smartphone', 'phone', 'iphone', 'galaxy', 'pixel', 'xiaomi', 'redmi', 'poco', 'oppo', 'vivo',
      'realme', 'honor', 'huawei', 'infinix', 'laptop', 'notebook', 'tablet', 'ipad', 'smartwatch',
      'watch', 'earbuds', 'headphones', 'wearable', 'review', 'hands-on', 'unboxing', 'camera',
      'gaming', 'console', 'playstation', 'nintendo', 'gpu', 'monitor', 'accessories', 'price in malaysia',
      'rm', 'launch',
    ],
  },
  {
    slug: 'business',
    weight: 1,
    words: [
      'business', 'economy', 'digital economy', 'investment', 'revenue', 'profit', 'earnings', 'ipo',
      'bursa', 'startup', 'funding', 'ringgit', 'e-commerce', 'ecommerce', 'shopee', 'lazada', 'tiktok shop',
      'grab', 'e-wallet', 'ewallet', 'touch n go', 'duitnow', 'fintech', 'bank', 'mdec', 'data centre',
      'data center', 'budget 202', 'tax', 'sst',
    ],
  },
  {
    slug: 'malaysia',
    weight: 1,
    words: [
      'malaysia', 'malaysian', 'kuala lumpur', 'putrajaya', 'selangor', 'penang', 'johor', 'sabah',
      'sarawak', 'government', 'kerajaan', 'minister', 'menteri', 'ministry', 'kementerian', 'mykad',
      'jpj', 'lhdn', 'kkd', 'fahmi fadzil', 'gobind', 'mysejahtera', 'padu', 'mydigital',
    ],
  },
  {
    slug: 'technology',
    weight: 1,
    words: [
      'software', 'app', 'update', 'android', 'ios', 'windows', 'macos', 'cloud', 'internet', 'tech',
      'technology', 'digital', 'platform', 'social media', 'whatsapp', 'facebook', 'meta', 'google',
      'microsoft', 'apple', 'semiconductor', 'chip', 'ev ', 'electric vehicle', 'byd', 'tesla', 'proton',
    ],
  },
];

// WordPress category/tag names -> our slugs.
const META_MAP = [
  [/scam|fraud|cyber ?crime|phish/i, 'cybercrime'],
  [/secur|privacy/i, 'digital-security'],
  [/telco|telecom|5g|broadband|mobile plan|network/i, 'telco'],
  [/\bai\b|artificial intelligence/i, 'ai'],
  [/gadget|review|smartphone|phone|laptop|wearable|tablet|audio|gaming/i, 'gadgets'],
  [/business|econom|finance|fintech|e-?commerce/i, 'business'],
  [/malaysia|local|nation|government/i, 'malaysia'],
  [/tech|software|apps?|internet|auto|ev/i, 'technology'],
];

/**
 * @param {{title:string, excerpt:string, categories:string[], tags:string[]}} a
 * @param {string} fallback default category for the source
 * @returns {{category:string, scores:Object}}
 */
export function categorise(a, fallback = 'technology') {
  const scores = Object.fromEntries(CATEGORY_SLUGS.map((s) => [s, 0]));
  const title = ` ${String(a.title || '').toLowerCase()} `;
  const body = ` ${String(a.excerpt || '').toLowerCase()} `;

  for (const rule of RULES) {
    for (const w of rule.words) {
      if (title.includes(w)) scores[rule.slug] += rule.weight * 2;
      else if (body.includes(w)) scores[rule.slug] += rule.weight;
    }
  }
  for (const name of [...(a.categories || []), ...(a.tags || [])]) {
    for (const [re, slug] of META_MAP) {
      if (re.test(name)) {
        scores[slug] += 3;
        break;
      }
    }
  }

  let best = fallback;
  let bestScore = 0;
  for (const slug of CATEGORY_SLUGS) {
    if (scores[slug] > bestScore) {
      best = slug;
      bestScore = scores[slug];
    }
  }
  return { category: best, scores };
}
