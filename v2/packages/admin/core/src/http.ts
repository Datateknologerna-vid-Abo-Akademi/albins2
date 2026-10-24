import { HttpError, type AppEnv } from '@albins/admin-kernel'
import type { Context } from 'hono'
import type { JsonValue } from '@albins/admin-contracts'

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
}

export const SHELL_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

export function baseHeaders(extra: Record<string, string> = {}): Headers {
  const headers = new Headers(SECURITY_HEADERS)
  for (const [name, value] of Object.entries(extra)) headers.set(name, value)
  return headers
}

export function applyBaseHeaders(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = baseHeaders({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  })
  return new Response(JSON.stringify(body), { status, headers })
}

export function dataResponse<T>(data: T, status = 200): Response {
  return jsonResponse({ data }, status)
}

/**
 * Public read routes opt out of the admin `no-store` rule. Cloudflare may cache
 * publicly; 60 seconds in the browser and 5 minutes at the edge is short enough
 * for a content preview workflow.
 */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=60'
/**
 * Edge TTL for an eventual Workers Cache / Cache API layer. s-maxage is not
 * used here because it disables stale-while-revalidate; a separate header keeps
 * the browser and edge windows independent.
 */
export const PUBLIC_CDN_CACHE_CONTROL = 'public, max-age=300'

export function publicDataResponse<T>(data: T, status = 200): Response {
  return jsonResponse({ data }, status, {
    'cache-control': PUBLIC_CACHE_CONTROL,
    'cdn-cache-control': PUBLIC_CDN_CACHE_CONTROL,
  })
}

/**
 * Like `dataResponse`, but built through the Hono context so prepared headers
 * (notably `Set-Cookie` from `setCookie`) are merged into the response. Used by
 * the session routes.
 */
export function respondData<T>(c: Context<AppEnv>, data: T, status = 200): Response {
  return c.body(JSON.stringify({ data }), status as never, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  return jsonResponse({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  }, status)
}

export function validationFailure(details: Record<string, unknown>): HttpError {
  return new HttpError(422, 'VALIDATION_FAILED', 'Validation failed', details)
}

export function methodNotAllowedResponse(allowed: readonly string[]): Response {
  const response = errorResponse(405, 'METHOD_NOT_ALLOWED', 'Method not allowed')
  response.headers.set('allow', allowed.join(', '))
  return response
}

export function htmlResponse(html: string, status = 200, cacheControl = 'no-cache'): Response {
  const headers = baseHeaders({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': cacheControl,
    'content-security-policy': SHELL_CSP,
  })
  return new Response(html, { status, headers })
}

export function redirectResponse(location: string, status = 302): Response {
  return new Response(null, {
    status,
    headers: baseHeaders({ location, 'cache-control': 'no-store' }),
  })
}

export function notFoundResponse(message = 'Not found'): Response {
  return errorResponse(404, 'NOT_FOUND', message)
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return errorResponse(error.status, error.code, error.message, error.details)
  }
  console.error('Unhandled request error', error)
  return errorResponse(500, 'INTERNAL_ERROR', 'Internal server error')
}

export type { JsonValue }
