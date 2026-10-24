import { HttpError, type AppEnv, type RequestContext } from '@albins/admin-kernel'
import type { Context } from 'hono'
import type { Identity } from './tokens.js'

/**
 * The identity resolved by the auth middleware, stored against the request
 * scope. Keying on the per-request scope (rather than a header or a mutable
 * global) keeps concurrent requests isolated and avoids adding a Hono variable
 * to the kernel's frozen AppEnv type.
 */
const identities = new WeakMap<RequestContext, Identity | null>()
const requestLocales = new WeakMap<RequestContext, string>()

export function setRequestIdentity(scope: RequestContext, identity: Identity | null): void {
  identities.set(scope, identity)
}

export function scopeOf(c: Context<AppEnv>): RequestContext {
  return c.get('scope')
}

export function setRequestLocale(scope: RequestContext, locale: string): void {
  requestLocales.set(scope, locale)
}

export function localeOf(scope: RequestContext): string | undefined {
  return requestLocales.get(scope)
}

/** Active content locale for this request, if the locale middleware ran. */
export function getRequestLocale(c: Context<AppEnv>): string | undefined {
  return requestLocales.get(scopeOf(c))
}

/** Active content locale, or a 500 when a route is missing the middleware. */
export function requireRequestLocale(c: Context<AppEnv>): string {
  const locale = getRequestLocale(c)
  if (locale === undefined) {
    throw new HttpError(500, 'INTERNAL_ERROR', 'Content locale was not resolved')
  }
  return locale
}

export function getRequestIdentity(c: Context<AppEnv>): Identity | null {
  return identities.get(scopeOf(c)) ?? null
}

/** Throws the standard 401 envelope when the middleware did not resolve a user. */
export function requireRequestIdentity(c: Context<AppEnv>): Identity {
  const identity = getRequestIdentity(c)
  if (!identity) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required')
  }
  return identity
}
