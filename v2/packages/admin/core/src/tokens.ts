import { token, type RequestContext, type Token } from '@albins/admin-kernel'
import type { DrizzleD1Database } from 'drizzle-orm/d1'
import type { SessionUser } from '@albins/admin-contracts'

/**
 * Service contracts owned by @albins/admin-core and provided by implementation
 * packages. Tokens are compared by identity, so a plugin must import the token
 * from this package rather than creating an equivalent one.
 */

/**
 * The D1-backed Drizzle handle.
 *
 * The schema type is erased on purpose: resources are generic over arbitrary
 * tables, and the typed query builder is still available through `select`,
 * `insert`, `update` and `delete`.
 */
export type Database = DrizzleD1Database<Record<string, unknown>>

export const databaseToken = token<Database>('database')

/**
 * The authenticated identity for one request. Permissions are computed once
 * when the identity is resolved and then cached for the rest of the request.
 */
export interface Identity {
  readonly user: SessionUser
  /** Effective permission strings: `*`, `<resource>.*` or exact. */
  readonly permissions: readonly string[]
  has(permission: string): boolean
}

/** Resolves the current request's session, if any. */
export interface IdentityService {
  resolve(scope: RequestContext): Promise<Identity | null>
}

export const identityToken = token<IdentityService>('identity')

/** Pure permission matching. Provided by @albins/admin-auth, used by any plugin. */
export interface PermissionService {
  /** True when any granted string matches `required`. */
  matches(granted: readonly string[], required: string): boolean
}

export const permissionsToken = token<PermissionService>('permissions')

export type { Token }
