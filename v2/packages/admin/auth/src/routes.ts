import type { AppEnv } from '@albins/admin-kernel'
import type { Context, Hono } from 'hono'
import type { JsonRecord, SessionUser } from '@albins/admin-contracts'
import {
  databaseToken,
  errorResponse,
  methodNotAllowedResponse,
  respondData,
  scopeOf,
  validationFailure,
  type Database,
} from '@albins/admin-core'
import { and, count, eq, gt, lt } from 'drizzle-orm'
import { timingSafeEqualString } from './crypto.js'
import {
  PASSWORD_MAX_LENGTH,
  passwordPolicyErrors,
  verifyPassword,
  hashPassword,
  DUMMY_PASSWORD_HASH,
} from './password.js'
import {
  buildSessionUser,
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  isSecureRequest,
  readSessionToken,
  resolveSession,
  setSessionCookie,
  usersExist,
} from './sessions.js'
import { loginAttempts, users } from './schema.js'
import { userSnapshot, type UserLifecycleService } from './lifecycle.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DEFAULT_MAX_FAILURES = 5
const DEFAULT_LOGIN_WINDOW_SECONDS = 15 * 60
const TOO_MANY_ATTEMPTS_MESSAGE = 'Too many login attempts. Try again later.'
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password'

export interface AuthRouteOptions {
  cookieName: string
  sessionTtlSeconds: number
  maxLoginFailures?: number
  loginWindowSeconds?: number
  /** Emits the setup user so member/profile modules can initialize. */
  lifecycle?: UserLifecycleService
}

/** Mounts session, login, logout and first-run setup routes. */
export function installAuthRoutes(app: Hono<AppEnv>, options: AuthRouteOptions): void {
  const maxFailures = options.maxLoginFailures ?? DEFAULT_MAX_FAILURES
  const windowSeconds = options.loginWindowSeconds ?? DEFAULT_LOGIN_WINDOW_SECONDS

  app.get('/api/auth/session', async (c) => {
    const db = scopeOf(c).get(databaseToken)
    const setupRequired = !(await usersExist(db))
    const token = readSessionToken(c.req.raw, options.cookieName)
    let user: SessionUser | null = null
    if (token !== null) {
      const resolved = await resolveSession(db, token)
      user = resolved?.user ?? null
    }
    return respondData(c, { user, setupRequired })
  })
  app.all('/api/auth/session', () => methodNotAllowedResponse(['GET']))

  app.post('/api/auth/login', async (c) => {
    const db = scopeOf(c).get(databaseToken)
    const input = await readJsonObject(c)
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
    const password = typeof input.password === 'string' ? input.password : ''
    const details: Record<string, string[]> = {}
    if (!EMAIL_PATTERN.test(email)) details.email = ['Enter your email address']
    if (password === '') details.password = ['Enter your password']
    if (password.length > PASSWORD_MAX_LENGTH) {
      details.password = [`Use at most ${PASSWORD_MAX_LENGTH} characters`]
    }
    if (Object.keys(details).length > 0) throw validationFailure(details)

    const ip = clientIp(c)
    const failures = await recentFailureCount(db, email, ip, windowSeconds)
    if (failures >= maxFailures) {
      return errorResponse(429, 'TOO_MANY_ATTEMPTS', TOO_MANY_ATTEMPTS_MESSAGE)
    }

    const rows = (await db.select().from(users).where(eq(users.email, email)).limit(1)) as unknown as Array<{
      id: string
      email: string
      name: string | null
      passwordHash: string
      isActive: boolean
      isSuperuser: boolean
      createdAt: Date
      updatedAt: Date
    }>
    const user = rows[0]
    let valid = false
    if (user) {
      valid = await verifyPassword(password, user.passwordHash)
    } else {
      // Burn the same PBKDF2 work for unknown emails so response time does not
      // reveal whether an account exists.
      await verifyPassword(password, DUMMY_PASSWORD_HASH)
    }
    if (!user || !valid || !user.isActive) {
      await recordLoginAttempt(db, { email, ip, success: false }, windowSeconds)
      return errorResponse(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE)
    }

    await recordLoginAttempt(db, { email, ip, success: true }, windowSeconds)
    await pruneLoginAttempts(db, windowSeconds)
    const { token } = await createSession(
      db,
      user.id,
      { ip, userAgent: c.req.header('user-agent') ?? null },
      options.sessionTtlSeconds,
    )
    setSessionCookie(c, token, {
      cookieName: options.cookieName,
      ttlSeconds: options.sessionTtlSeconds,
      secure: isSecureRequest(c.req.raw),
    })
    return respondData(c, { user: await buildSessionUser(db, user) })
  })
  app.all('/api/auth/login', () => methodNotAllowedResponse(['POST']))

  app.post('/api/auth/logout', async (c) => {
    const db = scopeOf(c).get(databaseToken)
    const token = readSessionToken(c.req.raw, options.cookieName)
    if (token !== null) await deleteSessionByToken(db, token)
    clearSessionCookie(c, options.cookieName, isSecureRequest(c.req.raw))
    return respondData(c, { ok: true })
  })
  app.all('/api/auth/logout', () => methodNotAllowedResponse(['POST']))
  app.all('/api/auth/*', () => methodNotAllowedResponse(['GET', 'POST']))

  app.post('/api/setup', async (c) => {
    // Known limitation: this is a check-then-insert race. Two concurrent setup
    // calls that both hold SETUP_TOKEN could each create a superuser. D1
    // serializes writes but not the pair. The token requirement makes the race
    // require the same token holder, so the slice documents it instead of
    // adding a singleton marker table.
    const scope = scopeOf(c)
    const db = scope.get(databaseToken)
    if (await usersExist(db)) {
      return errorResponse(409, 'SETUP_COMPLETE', 'Setup has already been completed')
    }
    const expectedToken = readSetupToken(scope.env)
    if (expectedToken === null) {
      return errorResponse(403, 'SETUP_DISABLED', 'Setup is disabled: SETUP_TOKEN is not configured')
    }
    const input = await readJsonObject(c)
    const suppliedToken = typeof input.setupToken === 'string' ? input.setupToken : ''
    if (suppliedToken === '' || !(await timingSafeEqualString(suppliedToken, expectedToken))) {
      return errorResponse(401, 'SETUP_TOKEN_INVALID', 'Invalid setup token')
    }

    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
    const password = typeof input.password === 'string' ? input.password : ''
    const details: Record<string, string[]> = {}
    if (!EMAIL_PATTERN.test(email)) details.email = ['Enter a valid email address']
    if (password === '') details.password = ['This field is required']
    else {
      const policy = passwordPolicyErrors(password)
      if (policy.length > 0) details.password = policy
    }
    let name: string | null = null
    if (input.name !== undefined && input.name !== null) {
      if (typeof input.name !== 'string') details.name = ['Enter a name']
      else {
        const trimmed = input.name.trim()
        name = trimmed === '' ? null : trimmed
      }
    }
    if (Object.keys(details).length > 0) throw validationFailure(details)

    const now = new Date()
    const userId = crypto.randomUUID()
    const passwordHash = await hashPassword(password)
    await db.insert(users).values({
      id: userId,
      email,
      name,
      passwordHash,
      isActive: true,
      isSuperuser: true,
      createdAt: now,
      updatedAt: now,
    })
    if (options.lifecycle) {
      await options.lifecycle.emit({
        type: 'created',
        user: userSnapshot({
          id: userId,
          email,
          name,
          isActive: true,
          isSuperuser: true,
        }),
        db,
        scope,
      })
    }
    const { token } = await createSession(
      db,
      userId,
      { ip: clientIp(c), userAgent: c.req.header('user-agent') ?? null },
      options.sessionTtlSeconds,
    )
    setSessionCookie(c, token, {
      cookieName: options.cookieName,
      ttlSeconds: options.sessionTtlSeconds,
      secure: isSecureRequest(c.req.raw),
    })
    const user = await buildSessionUser(db, {
      id: userId,
      email,
      name,
      passwordHash,
      isActive: true,
      isSuperuser: true,
      createdAt: now,
      updatedAt: now,
    })
    return respondData(c, { user }, 201)
  })
  app.all('/api/setup', () => methodNotAllowedResponse(['POST']))
}

function readSetupToken(env: Record<string, unknown>): string | null {
  const value = env['SETUP_TOKEN']
  if (typeof value !== 'string' || value.trim() === '') return null
  return value
}

/**
 * Trust boundary: on Cloudflare Workers the platform sets `CF-Connecting-IP`
 * and strips client-supplied values, so it is safe to key the login limiter on
 * it. `X-Forwarded-For` is deliberately ignored: in dev or behind a non-Cloudflare
 * proxy a client could set it and rotate the rate-limit key. Without the header
 * (workerd tests) every request shares the `unknown` bucket, which is the
 * conservative choice.
 */
function clientIp(c: Context<AppEnv>): string {
  const forwarded = c.req.header('cf-connecting-ip')
  if (forwarded !== undefined && forwarded.trim() !== '') return forwarded.trim()
  return 'unknown'
}

async function recentFailureCount(
  db: Database,
  email: string,
  ip: string,
  windowSeconds: number,
): Promise<number> {
  const since = new Date(Date.now() - windowSeconds * 1000)
  const rows = (await db
    .select({ value: count() })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.email, email),
        eq(loginAttempts.ip, ip),
        eq(loginAttempts.success, false),
        gt(loginAttempts.createdAt, since),
      ),
    )) as unknown as Array<{ value: number }>
  return Number(rows[0]?.value ?? 0)
}

async function recordLoginAttempt(
  db: Database,
  attempt: { email: string; ip: string; success: boolean },
  windowSeconds: number,
): Promise<void> {
  await db.insert(loginAttempts).values({
    id: crypto.randomUUID(),
    email: attempt.email,
    ip: attempt.ip,
    success: attempt.success,
    createdAt: new Date(),
  })
  // Keep the audit table bounded. Rows older than the window can no longer
  // affect the limiter, so a prune is safe at any time.
  if (!attempt.success && Math.random() < 0.05) {
    await pruneLoginAttempts(db, windowSeconds)
  }
}

async function pruneLoginAttempts(db: Database, windowSeconds: number): Promise<void> {
  const cutoff = new Date(Date.now() - windowSeconds * 1000)
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, cutoff))
}

async function readJsonObject(c: Context<AppEnv>): Promise<JsonRecord> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw validationFailure({ body: ['Invalid JSON body'] })
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw validationFailure({ body: ['Expected a JSON object'] })
  }
  return raw as JsonRecord
}
