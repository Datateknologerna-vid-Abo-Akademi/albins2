import { HttpError } from '@albins/admin-kernel'
import type { JsonRecord } from '@albins/admin-contracts'
import {
  defineResource,
  parseResourceFields,
  toJsonValue,
  validationFailure,
  type AdminRegistry,
  type ResourceContext,
  type ResourceDefinition,
  type Row,
} from '@albins/admin-core'
import { and, eq, inArray, ne } from 'drizzle-orm'
import { hashPassword, passwordPolicyErrors } from './password.js'
import {
  adminCapability,
  assertAdminRemains,
  assertAdminRemainsAfterRoleRemoval,
  roleGrantsWildcard,
} from './rbac-guards.js'
import {
  loginAttempts,
  rolePermissions,
  roles,
  sessions,
  userRoles,
  users,
} from './schema.js'
import {
  userSnapshot,
  type UserLifecycleService,
} from './lifecycle.js'

const ROLE_NAME_PATTERN = /^[a-z][a-z0-9_-]*$/

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

function readRoleIds(input: JsonRecord): string[] | undefined {
  const raw = input.roles
  if (raw === undefined || raw === null) return undefined
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
    throw validationFailure({ roles: ['Enter a list of role ids'] })
  }
  const unique = [...new Set(raw as string[])]
  // D1 allows at most 100 bound parameters per query; the role existence check
  // uses one per id, so keep the list well below that.
  if (unique.length > 50) {
    throw validationFailure({ roles: ['At most 50 roles can be assigned'] })
  }
  return unique
}

async function assertRoleIdsExist(
  context: ResourceContext,
  roleIds: readonly string[],
): Promise<void> {
  if (roleIds.length === 0) return
  const found = (await context.db
    .select({ id: roles.id })
    .from(roles)
    .where(inArray(roles.id, [...roleIds]))) as unknown as Array<{ id: string }>
  if (found.length !== roleIds.length) {
    throw validationFailure({ roles: ['One or more roles do not exist'] })
  }
}

async function roleIdsForUser(context: ResourceContext, userId: string): Promise<string[]> {
  const rows = (await context.db
    .select({ roleId: userRoles.roleId })
    .from(userRoles)
    .where(eq(userRoles.userId, userId))) as unknown as Array<{ roleId: string }>
  return rows.map((row) => row.roleId)
}

async function replaceUserRoles(
  context: ResourceContext,
  userId: string,
  roleIds: readonly string[],
): Promise<void> {
  await context.db.delete(userRoles).where(eq(userRoles.userId, userId))
  if (roleIds.length === 0) return
  await context.db
    .insert(userRoles)
    .values(roleIds.map((roleId) => ({ userId, roleId })))
}

async function assertEmailAvailable(
  context: ResourceContext,
  email: string,
  excludeUserId?: string,
): Promise<void> {
  const rows = (await context.db
    .select({ id: users.id })
    .from(users)
    .where(
      excludeUserId === undefined
        ? eq(users.email, email)
        : and(eq(users.email, email), ne(users.id, excludeUserId)),
    )
    .limit(1)) as unknown as Array<{ id: string }>
  if (rows.length > 0) {
    throw validationFailure({ email: ['This email address is already registered'] })
  }
}

function requiredNewPassword(input: JsonRecord): string {
  const password = input.password
  if (typeof password !== 'string' || password === '') {
    throw validationFailure({ password: ['This field is required'] })
  }
  const errors = passwordPolicyErrors(password)
  if (errors.length > 0) throw validationFailure({ password: errors })
  return password
}

function changedPassword(input: JsonRecord): string | undefined {
  const password = input.password
  if (password === undefined || password === null || password === '') return undefined
  if (typeof password !== 'string') {
    throw validationFailure({ password: ['Enter a password'] })
  }
  const errors = passwordPolicyErrors(password)
  if (errors.length > 0) throw validationFailure({ password: errors })
  return password
}

/* -------------------------------------------------------------------------- */
/* Users                                                                      */
/* -------------------------------------------------------------------------- */

export interface UsersResourceOptions {
  /** Receives created/updated/deleted events after the user write succeeds. */
  lifecycle?: UserLifecycleService
  /** Include the roles relation and role assignment writes. Defaults to true. */
  includeRoles?: boolean
}

export function createUsersResource(options: UsersResourceOptions = {}): ResourceDefinition {
  const includeRoles = options.includeRoles ?? true
  const lifecycle = options.lifecycle
  let definition: ResourceDefinition
  definition = defineResource({
    name: 'users',
    table: users,
    label: 'User',
    pluralLabel: 'Users',
    group: 'Access',
    titleField: 'email',
    list: {
      columns: ['email', 'name', 'isActive', 'isSuperuser', 'createdAt'],
      searchable: ['email', 'name'],
      sortable: ['createdAt', 'email'],
      defaultSort: { field: 'createdAt', dir: 'desc' },
    },
    fields: {
      email: { type: 'email' },
      passwordHash: { hidden: true },
      password: {
        type: 'password',
        createOnly: true,
        required: true,
        label: 'Password',
        help: 'At least 10 characters (12 or more is recommended).',
      },
      isActive: { label: 'Active' },
      isSuperuser: { label: 'Superuser' },
      ...(includeRoles
        ? {
            roles: {
              type: 'relation' as const,
              relation: { resource: 'roles', multiple: true },
              label: 'Roles',
            },
          }
        : {}),
    },
    permissions: {
      view: 'users.read',
      create: 'users.create',
      update: 'users.update',
      delete: 'users.delete',
    },
    parseCreate: async (input, context) => {
      const values = parseResourceFields(definition, input, { partial: false })
      const password = requiredNewPassword(input)
      values.passwordHash = await hashPassword(password)
      return values
    },
    parseUpdate: async (input) => {
      const values = parseResourceFields(definition, input, { partial: true })
      const password = changedPassword(input)
      if (password !== undefined) values.passwordHash = await hashPassword(password)
      return values
    },
    hooks: {
      beforeCreate: async (values, input, context) => {
        const email = values.email
        if (typeof email === 'string') await assertEmailAvailable(context, email)
        if (includeRoles) {
          const roleIds = readRoleIds(input) ?? []
          await assertRoleIdsExist(context, roleIds)
        }
      },
      afterCreate: async (row, input, context) => {
        if (includeRoles) {
          const roleIds = readRoleIds(input) ?? []
          await replaceUserRoles(context, String(row.id), roleIds)
        }
        if (lifecycle) {
          await lifecycle.emit({
            type: 'created',
            user: userSnapshot(row),
            db: context.db,
            scope: context.scope,
          })
        }
      },
      beforeUpdate: async (changes, current, input, context) => {
        if (typeof changes.email === 'string') {
          await assertEmailAvailable(context, changes.email, String(current.id))
        }
        const nextRoleIds = includeRoles ? readRoleIds(input) : undefined
        if (nextRoleIds !== undefined) await assertRoleIdsExist(context, nextRoleIds)
        const touchesAccess =
          changes.isActive !== undefined ||
          changes.isSuperuser !== undefined ||
          nextRoleIds !== undefined
        if (!touchesAccess) return
        const currentRoleIds = await roleIdsForUser(context, String(current.id))
        const targetRoleIds = nextRoleIds ?? currentRoleIds
        const nextCapable = await adminCapability(
          context.db,
          {
            isActive: (changes.isActive as boolean | undefined) ?? Boolean(current.isActive),
            isSuperuser:
              (changes.isSuperuser as boolean | undefined) ?? Boolean(current.isSuperuser),
          },
          targetRoleIds,
        )
        await assertAdminRemains(context.db, String(current.id), nextCapable)
      },
      afterUpdate: async (row, previous, input, context) => {
        if (includeRoles) {
          const roleIds = readRoleIds(input)
          if (roleIds !== undefined) {
            await replaceUserRoles(context, String(row.id), roleIds)
          }
        }
        if (lifecycle) {
          await lifecycle.emit({
            type: 'updated',
            user: userSnapshot(row),
            previous: userSnapshot(previous),
            db: context.db,
            scope: context.scope,
          })
        }
      },
      beforeDelete: async (row, context) => {
        const id = String(row.id)
        if (id === context.identity.user.id) {
          throw new HttpError(409, 'SELF_DELETE', 'You cannot delete your own account')
        }
        const currentRoleIds = await roleIdsForUser(context, id)
        const capable = await adminCapability(
          context.db,
          { isActive: Boolean(row.isActive), isSuperuser: Boolean(row.isSuperuser) },
          currentRoleIds,
        )
        await assertAdminRemains(context.db, id, !capable)
      },
      afterDelete: async (row, context) => {
        const id = String(row.id)
        await context.db.delete(userRoles).where(eq(userRoles.userId, id))
        await context.db.delete(sessions).where(eq(sessions.userId, id))
        if (typeof row.email === 'string') {
          await context.db.delete(loginAttempts).where(eq(loginAttempts.email, row.email))
        }
        if (lifecycle) {
          await lifecycle.emit({
            type: 'deleted',
            user: userSnapshot(row),
            db: context.db,
            scope: context.scope,
          })
        }
      },
    },
    serializeMany: async (rows, context) => {
      const ids = rows.map((row) => String(row.id))
      const links = includeRoles && ids.length > 0
        ? ((await context.db
            .select({ userId: userRoles.userId, roleId: userRoles.roleId })
            .from(userRoles)
            .where(inArray(userRoles.userId, ids))) as unknown as Array<{
            userId: string
            roleId: string
          }>)
        : []
      return rows.map((row) => ({
        id: String(row.id),
        email: String(row.email),
        name: row.name === null || row.name === undefined ? null : String(row.name),
        isActive: Boolean(row.isActive),
        isSuperuser: Boolean(row.isSuperuser),
        createdAt: toJsonValue(row.createdAt) ?? null,
        updatedAt: toJsonValue(row.updatedAt) ?? null,
        ...(includeRoles
          ? {
              roles: links
                .filter((link) => link.userId === String(row.id))
                .map((link) => link.roleId),
            }
          : {}),
      }))
    },
  })
  return definition
}

/* -------------------------------------------------------------------------- */
/* Roles                                                                      */
/* -------------------------------------------------------------------------- */

function readPermissionList(
  input: JsonRecord,
  registry: AdminRegistry,
): string[] | undefined {
  const raw = input.permissions
  if (raw === undefined || raw === null) return undefined
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
    throw validationFailure({ permissions: ['Enter a list of permission strings'] })
  }
  const known = registry.permissionSet()
  const values = [...new Set(raw as string[])]
  const unknown = values.filter((permission) => !known.has(permission))
  if (unknown.length > 0) {
    throw validationFailure({ permissions: [`Unknown permission: ${unknown.join(', ')}`] })
  }
  return values
}

function normalizeRoleName(values: Record<string, unknown>): void {
  if (typeof values.name !== 'string') return
  const name = values.name.trim().toLowerCase()
  if (!ROLE_NAME_PATTERN.test(name)) {
    throw validationFailure({
      name: ['Use lowercase letters, digits, hyphens and underscores, starting with a letter'],
    })
  }
  values.name = name
}

async function assertRoleNameAvailable(
  context: ResourceContext,
  name: string,
  excludeRoleId?: string,
): Promise<void> {
  const rows = (await context.db
    .select({ id: roles.id })
    .from(roles)
    .where(
      excludeRoleId === undefined
        ? eq(roles.name, name)
        : and(eq(roles.name, name), ne(roles.id, excludeRoleId)),
    )
    .limit(1)) as unknown as Array<{ id: string }>
  if (rows.length > 0) {
    throw validationFailure({ name: ['A role with this name already exists'] })
  }
}

async function replaceRolePermissions(
  context: ResourceContext,
  roleId: string,
  permissions: readonly string[],
): Promise<void> {
  await context.db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId))
  if (permissions.length === 0) return
  await context.db
    .insert(rolePermissions)
    .values(permissions.map((permission) => ({ roleId, permission })))
}

export function createRolesResource(registry: AdminRegistry): ResourceDefinition {
  let definition: ResourceDefinition
  definition = defineResource({
    name: 'roles',
    table: roles,
    label: 'Role',
    pluralLabel: 'Roles',
    group: 'Access',
    titleField: 'name',
    list: {
      columns: ['name', 'label', 'permissions'],
      searchable: ['name', 'label'],
      sortable: ['name', 'label'],
      defaultSort: { field: 'name', dir: 'asc' },
    },
    fields: {
      name: { help: 'Machine name used in permission checks, for example "editor".' },
      permissions: {
        type: 'select',
        multiple: true,
        label: 'Permissions',
        help: 'Choose which actions this role grants.',
        options: () => registry.permissionOptions(),
      },
    },
    permissions: {
      view: 'roles.read',
      create: 'roles.create',
      update: 'roles.update',
      delete: 'roles.delete',
    },
    parseCreate: async (input) => {
      const values = parseResourceFields(definition, input, { partial: false })
      normalizeRoleName(values)
      readPermissionList(input, registry)
      return values
    },
    parseUpdate: async (input) => {
      const values = parseResourceFields(definition, input, { partial: true })
      normalizeRoleName(values)
      readPermissionList(input, registry)
      return values
    },
    hooks: {
      beforeCreate: async (values, input, context) => {
        if (typeof values.name === 'string') {
          await assertRoleNameAvailable(context, values.name)
        }
        readPermissionList(input, registry)
      },
      afterCreate: async (row, input, context) => {
        const permissions = readPermissionList(input, registry) ?? []
        await replaceRolePermissions(context, String(row.id), permissions)
      },
      beforeUpdate: async (changes, current, input, context) => {
        if (typeof changes.name === 'string') {
          await assertRoleNameAvailable(context, changes.name, String(current.id))
        }
        const nextPermissions = readPermissionList(input, registry)
        if (nextPermissions === undefined) return
        const currentlyWildcard = await roleGrantsWildcard(context.db, String(current.id))
        if (currentlyWildcard && !nextPermissions.includes('*')) {
          await assertAdminRemainsAfterRoleRemoval(context.db, String(current.id))
        }
      },
      afterUpdate: async (row, _previous, input, context) => {
        const permissions = readPermissionList(input, registry)
        if (permissions !== undefined) {
          await replaceRolePermissions(context, String(row.id), permissions)
        }
      },
      beforeDelete: async (row, context) => {
        const wildcard = await roleGrantsWildcard(context.db, String(row.id))
        if (wildcard) await assertAdminRemainsAfterRoleRemoval(context.db, String(row.id))
      },
      afterDelete: async (row, context) => {
        const id = String(row.id)
        await context.db.delete(rolePermissions).where(eq(rolePermissions.roleId, id))
        await context.db.delete(userRoles).where(eq(userRoles.roleId, id))
      },
    },
    serializeMany: async (rows, context) => {
      const ids = rows.map((row) => String(row.id))
      const permissionRows = ids.length === 0
        ? []
        : ((await context.db
            .select({
              roleId: rolePermissions.roleId,
              permission: rolePermissions.permission,
            })
            .from(rolePermissions)
            .where(inArray(rolePermissions.roleId, ids))) as unknown as Array<{
            roleId: string
            permission: string
          }>)
      return rows.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        label: String(row.label),
        permissions: permissionRows
          .filter((entry) => entry.roleId === String(row.id))
          .map((entry) => entry.permission)
          .sort(),
        createdAt: toJsonValue(row.createdAt) ?? null,
        updatedAt: toJsonValue(row.updatedAt) ?? null,
      }))
    },
  })
  return definition
}

export interface AuthResources {
  users: ResourceDefinition
  roles: ResourceDefinition
}

export function createAuthResources(
  registry: AdminRegistry,
  options: UsersResourceOptions = {},
): AuthResources {
  return {
    users: createUsersResource(options),
    roles: createRolesResource(registry),
  }
}

/** Row shape used by the seed helpers. */
export type AuthRow = Row
