import { count, eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import type { SessionUser } from '@albins/admin-contracts'
import type { Database } from '@albins/admin-core'
import { bytesToBase64Url, randomBytes, sha256Hex } from './crypto.js'
import { effectivePermissions } from './permissions.js'
import {
  rolePermissions,
  roles,
  sessions,
  userRoles,
  users,
  type UserRow,
} from './schema.js'

/**
 * Cookie sessions.
 *
 * The cookie holds 32 random bytes as base64url. The database stores only the
 * SHA-256 hex of that token, so a database leak does not hand over live
 * sessions. Sessions expire after 7 days and expired rows are deleted lazily
 * when they are presented.
 */

export const DEFAULT_COOKIE_NAME = 'albins_admin_session'
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
const SESSION_TOKEN_BYTES = 32
export const SESSION_MAX_AGE = SESSION_TTL_SECONDS

export interface SessionDevice {
  ip?: string | null
  userAgent?: string | null
}

export interface ResolvedSession {
  user: SessionUser
  permissions: string[]
}

export function randomSessionToken(): string {
  return bytesToBase64Url(randomBytes(SESSION_TOKEN_BYTES))
}

export function hashSessionToken(token: string): Promise<string> {
  return sha256Hex(token)
}

/** Reads one cookie without a framework dependency; used from the raw request. */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) continue
    const key = part.slice(0, separator).trim()
    if (key !== name) continue
    const raw = part.slice(separator + 1).trim()
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }
  return null
}

export function readSessionToken(request: Request, cookieName: string): string | null {
  const token = readCookie(request, cookieName)
  if (token === null || token === '') return null
  return token
}

export function isSecureRequest(request: Request): boolean {
  return new URL(request.url).protocol === 'https:'
}

export interface SessionCookieOptions {
  cookieName: string
  ttlSeconds?: number
  secure: boolean
}

export function setSessionCookie(
  c: Context,
  token: string,
  options: SessionCookieOptions,
): void {
  setCookie(c, options.cookieName, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: options.ttlSeconds ?? SESSION_TTL_SECONDS,
    secure: options.secure,
  })
}

export function clearSessionCookie(c: Context, cookieName: string, secure = false): void {
  deleteCookie(c, cookieName, { path: '/', secure })
}

export async function createSession(
  db: Database,
  userId: string,
  device: SessionDevice = {},
  ttlSeconds: number = SESSION_TTL_SECONDS,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomSessionToken()
  const id = await hashSessionToken(token)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000)
  await db.insert(sessions).values({
    id,
    userId,
    expiresAt,
    createdAt: now,
    ip: device.ip ?? null,
    userAgent: device.userAgent ?? null,
  })
  return { token, expiresAt }
}

export async function deleteSessionByToken(db: Database, token: string): Promise<void> {
  const id = await hashSessionToken(token)
  await db.delete(sessions).where(eq(sessions.id, id))
}

export async function usersExist(db: Database): Promise<boolean> {
  const rows = (await db.select({ value: count() }).from(users)) as unknown as Array<{
    value: number
  }>
  return Number(rows[0]?.value ?? 0) > 0
}

/** Builds the wire session user, including role names and effective permissions. */
export async function buildSessionUser(db: Database, user: UserRow): Promise<SessionUser> {
  // One join fetches roles and their permissions together. This runs on every
  // authenticated admin request, so saving a D1 round trip matters more than
  // the small amount of duplicated permission data.
  const assignmentRows = (await db
    .select({ roleName: roles.name, permission: rolePermissions.permission })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .where(eq(userRoles.userId, user.id))) as unknown as Array<{
    roleName: string
    permission: string | null
  }>
  const roleNames = new Set<string>()
  const permissionNames = new Set<string>()
  for (const row of assignmentRows) {
    roleNames.add(row.roleName)
    if (row.permission !== null) permissionNames.add(row.permission)
  }
  const permissions = effectivePermissions(user.isSuperuser, [...permissionNames])
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    isSuperuser: user.isSuperuser,
    roles: [...roleNames],
    permissions,
  }
}

/**
 * Resolves a raw token into a session user. Expired sessions and sessions for
 * deactivated users are deleted and treated as unauthenticated.
 */
export async function resolveSession(
  db: Database,
  token: string,
): Promise<ResolvedSession | null> {
  const id = await hashSessionToken(token)
  const rows = (await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.id, id))
    .limit(1)) as unknown as Array<{ user: UserRow; session: { expiresAt: Date } }>
  const row = rows[0]
  if (!row) return null
  if (!row.user.isActive || row.session.expiresAt.getTime() <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, id))
    return null
  }
  const user = await buildSessionUser(db, row.user)
  return { user, permissions: user.permissions }
}
