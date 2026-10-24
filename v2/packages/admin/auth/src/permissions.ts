import type { PermissionService } from '@albins/admin-core'

/**
 * Permission matching.
 *
 * `*` grants everything, `<resource>.*` grants every action on one resource,
 * anything else is an exact string match.
 */
export function matchesPermission(
  granted: readonly string[],
  required: string,
): boolean {
  for (const permission of granted) {
    if (permission === '*' || permission === required) return true
    if (permission.endsWith('.*')) {
      const prefix = permission.slice(0, -1)
      if (required.startsWith(prefix)) return true
    }
  }
  return false
}

/** Effective permission strings for a user; superusers only carry `*`. */
export function effectivePermissions(
  isSuperuser: boolean,
  rolePermissions: readonly string[],
): string[] {
  if (isSuperuser) return ['*']
  return [...new Set(rolePermissions)]
}

export const permissionService: PermissionService = {
  matches: matchesPermission,
}
