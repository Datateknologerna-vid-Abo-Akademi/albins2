import type { Database } from '@albins/admin-core'
import { eq, inArray } from 'drizzle-orm'
import { hashPassword } from './password.js'
import { createAuthResources } from './resources.js'
import { createIdentityService } from './identity.js'
import { createUserLifecycleService, userLifecycleToken } from './lifecycle.js'
import { permissionService } from './permissions.js'
import { installAuthRoutes } from './routes.js'
import {
  rolePermissions,
  roles,
  userRoles,
  users,
  type UserRow,
} from './schema.js'
import { DEFAULT_COOKIE_NAME, SESSION_TTL_SECONDS, usersExist } from './sessions.js'
import { definePlugin, type PluginDefinition } from '@albins/admin-kernel'
import {
  adminRegistryToken,
  databaseToken,
  identityToken,
  permissionsToken,
} from '@albins/admin-core'

export interface AuthAdminOptions {
  /** Register the default users admin resource. Defaults to true. */
  users?: boolean
  /** Register the default roles admin resource. Defaults to true. */
  roles?: boolean
}

export interface AuthOptions {
  cookieName?: string
  sessionTtlSeconds?: number
  maxLoginFailures?: number
  loginWindowSeconds?: number
  /**
   * Turn off one or both default admin resources so a members or directory
   * module can register its own screens. Authentication and the auth API stay
   * active either way. Defaults to both enabled.
   */
  admin?: boolean | AuthAdminOptions
}

/**
 * @albins/admin-auth: credentials, sessions, RBAC and the users/roles admin
 * resources. Registers the request-scoped identity service used by the admin
 * API and computes permissions once per request.
 */
export function auth(options: AuthOptions = {}): PluginDefinition {
  const cookieName = options.cookieName ?? DEFAULT_COOKIE_NAME
  const sessionTtlSeconds = options.sessionTtlSeconds ?? SESSION_TTL_SECONDS
  const identityService = createIdentityService({ cookieName })
  const lifecycle = createUserLifecycleService()

  return definePlugin({
    name: 'auth',
    requires: [databaseToken, adminRegistryToken],
    provides: [identityToken, permissionsToken, userLifecycleToken],
    setup(ctx) {
      const registry = ctx.getStatic(adminRegistryToken)
      ctx.provide(identityToken, identityService)
      ctx.provide(permissionsToken, permissionService)
      ctx.provide(userLifecycleToken, lifecycle)
      const admin = options.admin ?? true
      const registerUsers =
        admin === true || (admin !== false && admin.users !== false)
      const registerRoles =
        admin === true || (admin !== false && admin.roles !== false)
      const resources = createAuthResources(registry, {
        lifecycle,
        includeRoles: registerRoles,
      })
      if (registerUsers) registry.register(resources.users)
      if (registerRoles) registry.register(resources.roles)
      installAuthRoutes(ctx.app, {
        cookieName,
        sessionTtlSeconds,
        lifecycle,
        ...(options.maxLoginFailures !== undefined
          ? { maxLoginFailures: options.maxLoginFailures }
          : {}),
        ...(options.loginWindowSeconds !== undefined
          ? { loginWindowSeconds: options.loginWindowSeconds }
          : {}),
      })
    },
  })
}

/* -------------------------------------------------------------------------- */
/* Seed and bootstrap helpers                                                 */
/* -------------------------------------------------------------------------- */

export const EDITOR_PERMISSIONS: readonly string[] = [
  'events.read',
  'events.create',
  'events.update',
  'events.delete',
  'events.publish',
]

export interface EditorRoleSeedOptions {
  name?: string
  label?: string
  permissions?: readonly string[]
}

export interface SeedResult {
  id: string
  created: boolean
}

/**
 * Creates (or refreshes) the demo editor role with the events permissions.
 * Never runs automatically: call it from a script or a test.
 */
export async function seedEditorRole(
  db: Database,
  options: EditorRoleSeedOptions = {},
): Promise<SeedResult> {
  const name = options.name ?? 'editor'
  const label = options.label ?? 'Editor'
  const permissions = options.permissions ?? EDITOR_PERMISSIONS
  const existing = (await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, name))
    .limit(1)) as unknown as Array<{ id: string }>
  const now = new Date()
  const roleId = existing[0]?.id ?? crypto.randomUUID()
  if (existing[0]) {
    await db.update(roles).set({ label, updatedAt: now }).where(eq(roles.id, roleId))
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId))
  } else {
    await db.insert(roles).values({ id: roleId, name, label, createdAt: now, updatedAt: now })
  }
  if (permissions.length > 0) {
    await db
      .insert(rolePermissions)
      .values(permissions.map((permission) => ({ roleId, permission })))
  }
  return { id: roleId, created: existing.length === 0 }
}

export interface DemoUserSeedOptions {
  email: string
  password: string
  name?: string | null
  /** Role names to assign. Defaults to the editor role. */
  roleNames?: readonly string[]
  roleIds?: readonly string[]
  isSuperuser?: boolean
}

/**
 * Creates (or refreshes) a demo user. Credentials are always supplied by the
 * caller; there are no default accounts in this repository.
 */
export async function seedDemoUser(
  db: Database,
  options: DemoUserSeedOptions,
): Promise<SeedResult> {
  if (!options.email || !options.password) {
    throw new Error('seedDemoUser() requires an email and a password')
  }
  const email = options.email.trim().toLowerCase()
  const passwordHash = await hashPassword(options.password)
  const now = new Date()
  const existing = (await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)) as unknown as Array<{ id: string }>
  const userId = existing[0]?.id ?? crypto.randomUUID()
  if (existing[0]) {
    await db
      .update(users)
      .set({
        name: options.name ?? null,
        passwordHash,
        isActive: true,
        isSuperuser: options.isSuperuser ?? false,
        updatedAt: now,
      })
      .where(eq(users.id, userId))
  } else {
    await db.insert(users).values({
      id: userId,
      email,
      name: options.name ?? null,
      passwordHash,
      isActive: true,
      isSuperuser: options.isSuperuser ?? false,
      createdAt: now,
      updatedAt: now,
    })
  }

  let roleIds = options.roleIds ? [...options.roleIds] : []
  if (roleIds.length === 0 && options.roleIds === undefined) {
    const names = options.roleNames ?? ['editor']
    if (names.length > 0) {
      const found = (await db
        .select({ id: roles.id })
        .from(roles)
        .where(inArray(roles.name, [...names]))) as unknown as Array<{ id: string }>
      roleIds = found.map((row) => row.id)
    }
  }
  await db.delete(userRoles).where(eq(userRoles.userId, userId))
  if (roleIds.length > 0) {
    await db.insert(userRoles).values(roleIds.map((roleId) => ({ userId, roleId })))
  }
  return { id: userId, created: existing.length === 0 }
}

export interface DemoSeedOptions {
  editorEmail: string
  editorPassword: string
  editorName?: string | null
}

/** Creates the editor role and a demo editor user. Never runs on deploy. */
export async function seedDemo(
  db: Database,
  options: DemoSeedOptions,
): Promise<{ role: SeedResult; user: SeedResult }> {
  const role = await seedEditorRole(db)
  const user = await seedDemoUser(db, {
    email: options.editorEmail,
    password: options.editorPassword,
    name: options.editorName ?? null,
    roleIds: [role.id],
  })
  return { role, user }
}

export interface BootstrapAdminOptions {
  email: string
  password: string
  name?: string | null
}

/**
 * Creates the first superuser directly through the database. The HTTP setup
 * endpoint is the supported path; this helper exists for scripts and tests that
 * already run inside a Worker context.
 */
export async function bootstrapFirstAdmin(
  db: Database,
  options: BootstrapAdminOptions,
): Promise<{ id: string }> {
  if (!options.email || !options.password) {
    throw new Error('bootstrapFirstAdmin() requires an email and a password')
  }
  if (await usersExist(db)) {
    throw new Error('bootstrapFirstAdmin(): users already exist')
  }
  const now = new Date()
  const id = crypto.randomUUID()
  const passwordHash = await hashPassword(options.password)
  await db.insert(users).values({
    id,
    email: options.email.trim().toLowerCase(),
    name: options.name ?? null,
    passwordHash,
    isActive: true,
    isSuperuser: true,
    createdAt: now,
    updatedAt: now,
  })
  return { id }
}

/** Exported for tests that need to inspect a user row without the API. */
export type { UserRow }
