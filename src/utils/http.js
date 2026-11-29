/** HTTP response helpers with secure headers and structured errors. */

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': (env && env.CORS_ORIGIN) || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...extra,
    },
  });
}

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorResponse(err, requestId) {
  const status = err instanceof HttpError ? err.status : 500;
  const body = {
    success: false,
    error: {
      status,
      code: err instanceof HttpError ? err.code : 'internal_error',
      message: err instanceof HttpError ? err.message : 'An unexpected error occurred.',
      ...(err instanceof HttpError && err.details ? { details: err.details } : {}),
    },
    request_id: requestId,
  };
  return json(body, status, { 'Cache-Control': 'no-store' });
}

export async function readJsonBody(request, maxBytes = 8192) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    throw new HttpError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
  }
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'payload_too_large', 'Request body is too large.');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON.');
  }
}
