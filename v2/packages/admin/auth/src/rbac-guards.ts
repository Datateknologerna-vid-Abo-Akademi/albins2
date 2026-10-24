import { HttpError } from '@albins/admin-kernel'
import type { Database } from '@albins/admin-core'
import { and, eq, inArray } from 'drizzle-orm'
import { rolePermissions, userRoles, users } from './schema.js'

/**
 * Guards that keep the last administrator from being removed. They are checked
 * on user updates/deletes and on role changes that drop the wildcard
 * permission, so an installation cannot accidentally lock itself out.
 */

const LAST_ADMIN_CODE = 'LAST_SUPERUSER'
const LAST_ADMIN_MESSAGE = 'Cannot remove the last active superuser'

/**
 * Ids of active users that can administer the install, either through the
 * superuser flag or through a role that grants `*`. Pass `excludeRoleId` to
 * simulate a role losing its wildcard permission.
 */
export async function adminUserIds(
  db: Database,
  excludeRoleId?: string,
): Promise<Set<string>> {
  const superuserRows = (await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.isActive, true), eq(users.isSuperuser, true)))) as unknown as Array<{
    id: string
  }>
  const wildcardRows = (await db
    .select({ roleId: rolePermissions.roleId })
    .from(rolePermissions)
    .where(eq(rolePermissions.permission, '*'))) as unknown as Array<{ roleId: string }>
  const wildcardRoleIds = [
    ...new Set(
      wildcardRows.map((row) => row.roleId).filter((roleId) => roleId !== excludeRoleId),
    ),
  ]
  let viaRoles: Array<{ id: string }> = []
  if (wildcardRoleIds.length > 0) {
    viaRoles = (await db
      .selectDistinct({ id: users.id })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(
        and(eq(users.isActive, true), inArray(userRoles.roleId, wildcardRoleIds)),
      )) as unknown as Array<{ id: string }>
  }
  return new Set([...superuserRows, ...viaRoles].map((row) => row.id))
}

export async function roleGrantsWildcard(db: Database, roleId: string): Promise<boolean> {
  const rows = (await db
    .select({ permission: rolePermissions.permission })
    .from(rolePermissions)
    .where(and(eq(rolePermissions.roleId, roleId), eq(rolePermissions.permission, '*')))
    .limit(1)) as unknown as Array<{ permission: string }>
  return rows.length > 0
}

export async function userHasWildcardRole(
  db: Database,
  roleIds: readonly string[],
): Promise<boolean> {
  if (roleIds.length === 0) return false
  const rows = (await db
    .select({ roleId: rolePermissions.roleId })
    .from(rolePermissions)
    .where(
      and(
        inArray(rolePermissions.roleId, [...roleIds]),
        eq(rolePermissions.permission, '*'),
      ),
    )
    .limit(1)) as unknown as Array<{ roleId: string }>
  return rows.length > 0
}

/** True when the given next state would still be able to administer the app. */
export async function adminCapability(
  db: Database,
  state: { isActive: boolean; isSuperuser: boolean },
  roleIds: readonly string[],
): Promise<boolean> {
  if (!state.isActive) return false
  if (state.isSuperuser) return true
  return userHasWildcardRole(db, roleIds)
}

/**
 * Throws when changing `targetId` to a non-admin state would leave the install
 * with no administrator at all. Does nothing when the target was not an
 * administrator to begin with.
 */
export async function assertAdminRemains(
  db: Database,
  targetId: string,
  nextAdminCapable: boolean,
): Promise<void> {
  if (nextAdminCapable) return
  const admins = await adminUserIds(db)
  if (!admins.has(targetId)) return
  admins.delete(targetId)
  if (admins.size === 0) throw new HttpError(409, LAST_ADMIN_CODE, LAST_ADMIN_MESSAGE)
}

/** Throws when dropping a role's wildcard permission would leave no admin. */
export async function assertAdminRemainsAfterRoleRemoval(
  db: Database,
  roleId: string,
): Promise<void> {
  const remaining = await adminUserIds(db, roleId)
  if (remaining.size === 0) {
    throw new HttpError(409, LAST_ADMIN_CODE, LAST_ADMIN_MESSAGE)
  }
}
