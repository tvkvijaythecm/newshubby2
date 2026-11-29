/** Server-side input validation for API query parameters. */
import { HttpError } from './http.js';
import { CATEGORY_SLUGS } from '../services/categoriser.js';
import { SOURCE_SLUGS } from '../services/sources.js';

export const LANGUAGES = ['en', 'ms', 'zh'];
const MAX_LIMIT = 50;

function int(v, def, min, max, name) {
  if (v === null || v === undefined || v === '') return def;
  if (!/^\d{1,6}$/.test(v)) throw new HttpError(400, 'invalid_parameter', `"${name}" must be a positive integer.`);
  const n = parseInt(v, 10);
  if (n < min || n > max) throw new HttpError(400, 'invalid_parameter', `"${name}" must be between ${min} and ${max}.`);
  return n;
}

function date(v, name) {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d\d:\d\d)?)?$/.test(v)) {
    throw new HttpError(400, 'invalid_parameter', `"${name}" must be an ISO-8601 date (YYYY-MM-DD).`);
  }
  const d = new Date(v.length === 10 ? `${v}T00:00:00+08:00` : v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'invalid_parameter', `"${name}" is not a valid date.`);
  return d.toISOString();
}

/** Parse & validate list filters from a URLSearchParams object. */
export function parseListQuery(params, overrides = {}) {
  const q = {
    page: int(params.get('page'), 1, 1, 1000, 'page'),
    limit: int(params.get('limit'), 20, 1, MAX_LIMIT, 'limit'),
    category: params.get('category') || null,
    source: params.get('source') || null,
    language: params.get('language') || params.get('lang') || null,
    q: (params.get('q') || '').trim() || null,
    from: date(params.get('from'), 'from'),
    to: date(params.get('to'), 'to'),
    sort: (params.get('sort') || 'desc').toLowerCase(),
    ...overrides,
  };
  if (q.category && !CATEGORY_SLUGS.includes(q.category)) {
    throw new HttpError(400, 'invalid_parameter', 'Unknown category.', { allowed: CATEGORY_SLUGS });
  }
  if (q.source && !SOURCE_SLUGS.includes(q.source)) {
    throw new HttpError(400, 'invalid_parameter', 'Unknown source.', { allowed: SOURCE_SLUGS });
  }
  if (q.language && !LANGUAGES.includes(q.language)) {
    throw new HttpError(400, 'invalid_parameter', 'Unknown language.', { allowed: LANGUAGES });
  }
  if (!['asc', 'desc'].includes(q.sort)) {
    throw new HttpError(400, 'invalid_parameter', '"sort" must be "asc" or "desc".');
  }
  if (q.q) {
    if (q.q.length < 2) throw new HttpError(400, 'invalid_parameter', 'Search query must be at least 2 characters.');
    q.q = q.q.slice(0, 100);
  }
  return q;
}

export function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(email);
}

export function cleanText(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
