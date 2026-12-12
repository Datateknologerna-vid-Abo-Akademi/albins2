import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getCookie, setCookie } from 'hono/cookie'
import { sessionSchema } from '../../shared/schemas'
import type { AppEnv } from '../env'
import { verifyTurnstile } from '../middleware/turnstile'
import { cachedJson, cachedResponse } from '../services/edge-cache'
import { libraryDb, readSnapshot, readSummary, readVersion } from '../services/library'
import { deriveSongbookKey, sealSongbook } from '../services/payload'
import { createSessionToken, SESSION_TTL_SECONDS, verifySessionToken } from '../services/session'

const sessionCookie = 'albins_download'

export const publicApi = new Hono<AppEnv>()
  .get('/config', (c) => c.json({ siteKey: c.env.TURNSTILE_SITE_KEY }))
  .post('/session',
    bodyLimit({ maxSize: 8_192 }),
    zValidator('json', sessionSchema, (result, c) => {
      if (!result.success) return c.json({ error: 'A verification token is required.' }, 400)
    }),
    async (c) => {
      const { SESSION_SIGNING_SECRET, TURNSTILE_SECRET, TURNSTILE_HOSTNAMES } = c.env
      if (!SESSION_SIGNING_SECRET || !TURNSTILE_SECRET || !TURNSTILE_HOSTNAMES) {
        return c.json({ error: 'Songbook verification is unavailable.' }, 503)
      }
      const { token } = c.req.valid('json')
      const allowed = await verifyTurnstile(token, TURNSTILE_SECRET, TURNSTILE_HOSTNAMES, c.req.header('cf-connecting-ip'))
      if (!allowed) return c.json({ error: 'Verification failed. Please try again.' }, 403)
      const session = await createSessionToken(SESSION_SIGNING_SECRET)
      setCookie(c, sessionCookie, session.token, {
        path: '/api/songbook', maxAge: SESSION_TTL_SECONDS, httpOnly: true, sameSite: 'Strict',
        secure: new URL(c.req.url).protocol === 'https:',
      })
      return c.json({ ok: true as const })
    },
  )
  .get('/songbook/version', async (c) => {
    const version = await cachedJson(c, 'version', 30, async () => ({ version: await readVersion(libraryDb(c.env.DB)) }))
    return version
  })
  .get('/songbook/summary', async (c) => {
    const secret = c.env.SESSION_SIGNING_SECRET
    if (!secret) return c.json({ error: 'Songbook verification is unavailable.' }, 503)
    const cookie = getCookie(c, sessionCookie)
    if (!cookie || !await verifySessionToken(secret, cookie)) {
      return c.json({ error: 'Verify before opening the songbook.' }, 401)
    }
    const version = await readVersion(libraryDb(c.env.DB))
    const { key, id } = await deriveSongbookKey(secret, version)
    return cachedJson(c, `summary-${version}-${id}`, 300, async () => {
      const summary = await readSummary(libraryDb(c.env.DB))
      return { version: summary.version, key, songbook: summary.songbook }
    })
  })
  .get('/songbook', async (c) => {
    const secret = c.env.SESSION_SIGNING_SECRET
    if (!secret) return c.json({ error: 'Songbook verification is unavailable.' }, 503)
    const cookie = getCookie(c, sessionCookie)
    if (!cookie || !await verifySessionToken(secret, cookie)) {
      return c.json({ error: 'Verify before downloading the songbook.' }, 401)
    }
    const version = await readVersion(libraryDb(c.env.DB))
    const { id } = await deriveSongbookKey(secret, version)
    return cachedResponse(c, `songbook-${version}-${id}`, 300, async () => {
      const { sealed } = await sealSongbook(secret, version, await readSnapshot(libraryDb(c.env.DB)))
      return new Response(sealed, { headers: { 'Content-Type': 'application/octet-stream' } })
    })
  })
