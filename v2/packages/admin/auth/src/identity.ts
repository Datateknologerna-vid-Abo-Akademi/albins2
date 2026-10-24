import { databaseToken, type Identity, type IdentityService } from '@albins/admin-core'
import { matchesPermission } from './permissions.js'
import { readSessionToken, resolveSession } from './sessions.js'

/**
 * Request-scoped identity resolution. The auth middleware calls `resolve` once
 * per request; the kernel memoizes the service value and the middleware stores
 * the resulting identity for the rest of the request.
 */
export function createIdentityService(options: { cookieName: string }): IdentityService {
  return {
    async resolve(scope) {
      const token = readSessionToken(scope.request, options.cookieName)
      if (token === null) return null
      const db = scope.get(databaseToken)
      const resolved = await resolveSession(db, token)
      if (!resolved) return null
      const permissions = resolved.permissions
      const identity: Identity = {
        user: resolved.user,
        permissions,
        has: (permission: string) => matchesPermission(permissions, permission),
      }
      return identity
    },
  }
}
