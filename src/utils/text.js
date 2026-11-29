/** Text helpers: HTML sanitisation, language detection, de-duplication helpers. */

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™',
};

export function decodeEntities(str = '') {
  return String(str).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return '';
      try { return String.fromCodePoint(n); } catch { return ''; }
    }
    const v = NAMED[code.toLowerCase()];
    return v === undefined ? m : v;
  });
}

/** Remove all markup and return plain text (output is plain text, never HTML). */
export function stripHtml(html = '') {
  const noBlocks = String(html)
    .replace(/<(script|style|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(noBlocks)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Short excerpt only — we never store or display full third-party articles. */
export function makeExcerpt(text, max = 280) {
  const t = String(text || '')
    .replace(/\s*(The post .* appeared first on .*|Read more.*|\[…\]|\[\.\.\.\])\s*$/i, '')
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${cut.slice(0, sp > max * 0.6 ? sp : max).trim()}…`;
}

const BOILERPLATE = /^(the post .* appeared first on|read more|related:|also read|source:|\[…\]|\[\.\.\.\]|advertisement|sponsored|click here|follow us|join our|subscribe)/i;

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const CJK_PER_WORD = 2; // roughly two Chinese characters per English word for reading length

/** Reading-length word count that also works for Chinese text (which has no spaces). */
export function wordCount(text = '') {
  let n = 0;
  for (const tok of String(text).split(/\s+/)) {
    if (!tok) continue;
    const cjk = (tok.match(new RegExp(CJK.source, 'g')) || []).length;
    n += cjk ? Math.max(1, Math.ceil(cjk / CJK_PER_WORD)) + (tok.replace(new RegExp(CJK.source, 'g'), ' ').trim() ? 1 : 0) : 1;
  }
  return n;
}

/** First `n` reading-length words of `text`, cutting inside Chinese runs by character. */
function truncateWords(text, n) {
  let out = '';
  let used = 0;
  for (const tok of String(text).split(/(\s+)/)) {
    if (/^\s+$/.test(tok)) { out += tok; continue; }
    const w = wordCount(tok);
    if (used + w <= n) { out += tok; used += w; continue; }
    if (CJK.test(tok)) out += tok.slice(0, (n - used) * CJK_PER_WORD);
    break;
  }
  return out.trim();
}

/**
 * Reading preview: the opening paragraphs of a story as plain text, capped at roughly
 * `maxWords` words (or `maxChars` characters for CJK text). Never the full article.
 */
export function makePreview(html, { maxWords = 200, maxChars = 1400 } = {}) {
  const blocks = String(html || '')
    .replace(/<(script|style|iframe|noscript|svg|figure|figcaption|table|form|button)\b[\s\S]*?<\/\1>/gi, ' ')
    // Social embeds (tweets, Instagram, TikTok) are not part of the story text.
    .replace(/<blockquote\b[^>]*class="[^"]*(?:twitter|instagram|tiktok|embed)[^"]*"[\s\S]*?<\/blockquote>/gi, ' ')
    .split(/<\/(?:p|h[1-6]|li|div)>|<br\s*\/?>/i)
    .map((b) => stripHtml(b))
    .filter((t) => t.length >= 25 && !BOILERPLATE.test(t));
  const out = [];
  let words = 0;
  let chars = 0;
  for (const t of blocks) {
    const w = wordCount(t);
    const left = maxWords - words;
    if (words + w <= maxWords && chars + t.length <= maxChars) {
      out.push(t); words += w; chars += t.length;
      continue;
    }
    // Trim the paragraph that crosses the cap, unless very little room is left.
    if (left >= 25 && maxChars - chars >= 120) {
      const cut = truncateWords(t, left).slice(0, maxChars - chars);
      out.push(`${cut.replace(/[\s,;:.!?，。、；：-]+$/, '').trim()}…`);
    }
    break;
  }
  return out;
}

const MS_WORDS = ['yang', 'dan', 'untuk', 'dengan', 'ini', 'itu', 'tidak', 'akan', 'telah', 'kepada',
  'daripada', 'adalah', 'oleh', 'pada', 'dalam', 'bagi', 'juga', 'sudah', 'boleh', 'kerana', 'lebih',
  'baharu', 'harga', 'anda', 'kami', 'mereka', 'serta', 'selepas', 'sebelum', 'kini'];
const EN_WORDS = ['the', 'and', 'for', 'with', 'this', 'that', 'is', 'are', 'was', 'will', 'has',
  'have', 'from', 'to', 'of', 'in', 'on', 'it', 'you', 'its', 'new', 'now', 'after', 'by', 'at', 'be'];

/** Heuristic language detection: 'zh' | 'ms' | 'en'. Preserves the original language. */
export function detectLanguage(text = '', fallback = 'en') {
  const t = String(text);
  const cjk = (t.match(/[㐀-鿿]/g) || []).length;
  if (cjk >= 4 && cjk / Math.max(t.replace(/\s/g, '').length, 1) > 0.15) return 'zh';
  const words = t.toLowerCase().match(/[a-z]+/g) || [];
  if (words.length < 3) return fallback;
  let ms = 0;
  let en = 0;
  for (const w of words) {
    if (MS_WORDS.includes(w)) ms++;
    if (EN_WORDS.includes(w)) en++;
  }
  if (ms === 0 && en === 0) return fallback;
  return ms > en * 1.2 ? 'ms' : 'en';
}

/** Canonical URL used for de-duplication (lower-case host, no tracking params, no trailing slash). */
export function canonicalUrl(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref$|amp$)/i.test(k)) u.searchParams.delete(k);
    }
    u.pathname = u.pathname.replace(/\/amp\/?$/, '/').replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname}${u.pathname}${u.search}`;
  } catch {
    return String(url || '');
  }
}

const STOP = new Set([...EN_WORDS, ...MS_WORDS, 'a', 'an', 'as', 'or', 'but', 'not']);

export function titleTokens(title = '') {
  return String(title)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));
}

/** Order-independent fingerprint of a headline. */
export function titleFingerprint(title = '') {
  return [...new Set(titleTokens(title))].sort().join(' ');
}

/** Jaccard similarity of two headlines (0..1). */
export function headlineSimilarity(a, b) {
  const A = new Set(titleTokens(a));
  const B = new Set(titleTokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Validate & normalise an http(s) URL. Returns null if not safe. */
export function safeHttpsUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.toString();
  } catch {
    return null;
  }
}

export function toIso(value) {
  if (!value) return null;
  // WordPress *_gmt fields have no timezone suffix but are UTC.
  const s = /Z$|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function escapeXml(s = '') {
  return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}
