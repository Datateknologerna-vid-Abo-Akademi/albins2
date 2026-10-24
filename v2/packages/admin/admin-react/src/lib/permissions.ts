import type { SessionUser } from '@albins/admin-contracts'

/**
 * Permission matching, mirroring the server rules in the API contract:
 * `*` matches everything, `<resource>.*` matches every action on a resource,
 * otherwise the strings must match exactly.
 *
 * This only decides what the renderer shows. The server enforces every
 * permission again on every request.
 */
export function hasPermission(
  user: Pick<SessionUser, 'permissions' | 'isSuperuser'> | null | undefined,
  permission: string,
): boolean {
  if (!user || permission.trim() === '') return false
  if (user.isSuperuser) return true
  const granted = user.permissions ?? []
  if (granted.includes('*')) return true
  const resource = permission.split('.')[0]
  if (resource !== undefined && granted.includes(`${resource}.*`)) return true
  return granted.includes(permission)
}

export function hasAnyPermission(
  user: Pick<SessionUser, 'permissions' | 'isSuperuser'> | null | undefined,
  permissions: readonly string[],
): boolean {
  return permissions.some((permission) => hasPermission(user, permission))
}
