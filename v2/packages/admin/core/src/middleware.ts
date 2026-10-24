import type { AppEnv } from '@albins/admin-kernel'
import type { MiddlewareHandler } from 'hono'
import { applyBaseHeaders, errorResponse } from './http.js'
import { setRequestIdentity, setRequestLocale } from './context.js'
import type { AdminRegistry } from './registry.js'
import { identityToken } from './tokens.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Same-origin protection for mutations. Browsers send either `Origin` or
 * `Sec-Fetch-Site` on cross-site requests; a request carrying neither is
 * rejected as well, so a non-browser client must opt in explicitly.
 *
 * `/api/setup` is exempt because it is protected by SETUP_TOKEN and is called
 * by the CLI before any session exists.
 */
export const csrfMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next()
  const path = new URL(c.req.url).pathname
  if (path === '/api/setup') return next()
  const site = c.req.header('sec-fetch-site')
  const origin = c.req.header('origin')
  const expectedOrigin = new URL(c.req.url).origin
  if (site === 'same-origin' || (origin !== undefined && origin === expectedOrigin)) {
    return next()
  }
  return errorResponse(403, 'FORBIDDEN', 'Cross-site request blocked')
}

/**
 * Resolves the active content locale.
 *
 * Precedence: `x-albins-locale` header, then `?locale=`, then the configured
 * default. Empty values are treated as absent. Unknown codes fail with a 422
 * validation envelope instead of silently falling back.
 */
export function resolveRequestLocale(
  registry: AdminRegistry,
  header: string | undefined,
  query: string | null,
): string {
  const headerValue = header?.trim() ?? ''
  const queryValue = query?.trim() ?? ''
  const candidate = headerValue !== '' ? headerValue : queryValue
  if (candidate === '') return registry.defaultLocale
  return registry.requireLocale(candidate)
}

export function localeMiddleware(registry: AdminRegistry): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const locale = resolveRequestLocale(
      registry,
      c.req.header('x-albins-locale'),
      new URL(c.req.url).searchParams.get('locale'),
    )
    setRequestLocale(c.get('scope'), locale)
    await next()
  }
}

/** Resolves the session once per request and stores the identity on the scope. */
export const adminAuthMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const scope = c.get('scope')
  const service = scope.get(identityToken)
  const identity = await service.resolve(scope)
  if (!identity) {
    return errorResponse(401, 'UNAUTHORIZED', 'Authentication required')
  }
  setRequestIdentity(scope, identity)
  await next()
}

/**
 * Marks admin API responses as uncacheable. `/api/public/*` is deliberately
 * exempt: those routes are read-only and set their own public cache headers.
 */
export const noStoreMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  const path = new URL(c.req.url).pathname
  if (path.startsWith('/api/') && !path.startsWith('/api/public/')) {
    c.res.headers.set('cache-control', 'no-store')
  }
}

/** Applies the baseline security headers to responses not built by helpers. */
export const securityHeadersMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  c.res = applyBaseHeaders(c.res)
}
