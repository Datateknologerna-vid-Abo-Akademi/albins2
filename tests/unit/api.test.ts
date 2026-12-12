import { readdir, readFile } from 'node:fs/promises'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { openSongbook } from '../../src/client/public/sealed'
import { Miniflare } from 'miniflare'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { auditPageSchema, songbookSchema, songInputSchema, categoryInputSchema } from '../../src/shared/schemas'
import type { Bindings } from '../../src/server/env'
import app from '../../src/server'

const issuer = 'https://albins-test.cloudflareaccess.com'
const audience = 'albins-editor-test'
const origin = 'https://albins.example'
const secret = 'local-test-signing-secret-not-for-deploy'
const simulator = new Miniflare({ workers: [{
  config: { name: 'albins-unit', compatibilityDate: '2026-12-11', env: { DB: { type: 'd1', id: 'albins-unit' } } },
  legacy: { serviceWorkerScript: 'addEventListener("fetch", () => {})' },
}] })
let env: Bindings

beforeAll(async () => {
  const DB = await simulator.getD1Database('DB')
  const folder = new URL('../../migrations/', import.meta.url)
  const files = (await readdir(folder)).filter((name) => name.endsWith('.sql')).sort()
  for (const file of files) {
    const text = await readFile(new URL(file, folder), 'utf8')
    await DB.batch(text.split('--> statement-breakpoint').map((statement) => DB.prepare(statement.trim())))
  }
  env = { DB, TURNSTILE_SITE_KEY: 'site-key', TURNSTILE_HOSTNAMES: 'albins.example', TURNSTILE_SECRET: 'test-secret', SESSION_SIGNING_SECRET: secret, ACCESS_TEAM_DOMAIN: issuer, ACCESS_AUD: audience }
})
afterEach(() => vi.unstubAllGlobals())
afterAll(() => simulator.dispose())

const request = (path: string, init?: RequestInit) => app.request(origin + path, init, env)
const versionSchema = z.object({ version: z.string() })
const revision = async () => versionSchema.parse(await (await request('/api/songbook/version')).json()).version
const verifyResponse = (action = 'session', hostname = 'albins.example') => Response.json({ success: true, action, hostname })

async function getDownloadCookie() {
  const response = await request('/api/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'test-challenge' }),
  })
  return response
}

describe('public download boundary', () => {
  it('only serves a revision publicly and does not expose a song endpoint', async () => {
    expect(await revision()).toMatch(/^[a-f0-9]{32}$/)
    expect((await request('/api/songbook')).status).toBe(401)
    expect((await request('/api/songbook', { headers: { Cookie: 'albins_download=bad.cookie' } })).status).toBe(401)
    expect((await request('/api/song/1')).status).toBe(404)
  })

  it('requires Siteverify success, the correct action and an approved hostname', async () => {
    const mock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(verifyResponse('other'))
      .mockResolvedValueOnce(verifyResponse('session', 'elsewhere.example'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(verifyResponse())
      .mockResolvedValueOnce(Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] }))
    vi.stubGlobal('fetch', mock)
    for (let i = 0; i < 3; i++) expect((await getDownloadCookie()).status).toBe(403)
    const verified = await getDownloadCookie()
    expect(verified.status).toBe(200)
    const header = verified.headers.get('set-cookie')!
    expect(header).toContain('HttpOnly')
    expect(header).toContain('Secure')
    expect(header).toContain('Path=/api/songbook')
    expect((await getDownloadCookie()).status).toBe(403)
    const cookie = header.split(';')[0]
    const summaryResponse = await request('/api/songbook/summary', { headers: { Cookie: cookie } })
    expect(summaryResponse.headers.get('Cache-Control')).toContain('no-store')
    const summary = await summaryResponse.json() as { version: string, key: string, songbook: z.infer<typeof songbookSchema> }
    expect(summary.songbook.categories.every((category) => category.songs.length === 0)).toBe(true)
    expect(summary.key.length).toBeGreaterThan(20)

    const response = await request('/api/songbook', { headers: { Cookie: cookie } })
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    const bytes = await response.arrayBuffer()
    // The body must be sealed: no readable song data on the wire.
    expect(Buffer.from(bytes).toString('utf8')).not.toContain('Vårt Land')
    const snapshot = versionSchema.extend({ songbook: songbookSchema }).parse(await openSongbook(summary.key, bytes))
    expect(snapshot.version).toBe(await revision())
    expect(snapshot.songbook.name).toBe('Albins')
  })
})

it('requires valid Access for CRUD and rotates the revision only for successful writes', async () => {
  const key = await generateKeyPair('RS256', { extractable: true })
  const jwk = { ...await exportJWK(key.publicKey), alg: 'RS256', kid: 'test' }
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async (url) => {
    if (String(url) === issuer + '/cdn-cgi/access/certs') return Response.json({ keys: [jwk] })
    throw new Error('Unexpected upstream request')
  }))
  const jwt = (aud: string) => new SignJWT({ email: 'editor@example.se' }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setSubject('access-user-1').setAudience(aud).setIssuer(issuer).setIssuedAt().setExpirationTime('5m').sign(key.privateKey)
  const token = await jwt(audience)
  const editor = (path: string, method = 'GET', body?: unknown, requestOrigin = origin) => request('/admin/api' + path, {
    method,
    headers: { 'CF-Access-Jwt-Assertion': token, 'Origin': requestOrigin, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  expect((await request('/admin/api/library')).status).toBe(401)
  expect((await request('/admin/api/library', { headers: { 'CF-Access-Jwt-Assertion': await jwt('wrong-audience') } })).status).toBe(403)
  const old = await revision()
  expect((await editor('/categories', 'POST', { name: 'Test category', order: null }, 'https://elsewhere.example')).status).toBe(403)
  expect((await editor('/categories', 'POST', { name: '', order: null })).status).toBe(400)
  expect(await revision()).toBe(old)
  expect((await editor('/categories', 'POST', { name: 'Test category', order: null })).status).toBe(201)
  expect(await revision()).not.toBe(old)
  const librarySchema = z.object({
    songs: z.array(songInputSchema.extend({ id: z.number() })),
    categories: z.array(categoryInputSchema.extend({ id: z.number() })),
  })
  const library = async () => librarySchema.parse(await (await editor('/library')).json())
  const categoryId = (await library()).categories[0].id
  const draft = { categoryId, title: 'Test song', melody: null, author: null, pageNumber: null, negativePageNumber: null, order: null,
    content: '<p>Lyrics<script>alert(1)</script></p>' }
  expect((await editor('/songs', 'POST', { ...draft, categoryId: 9999 })).status).toBe(409)
  expect((await editor('/songs', 'POST', draft)).status).toBe(201)
  expect((await editor(`/categories/${categoryId}`, 'DELETE')).status).toBe(409)
  const [song] = (await library()).songs
  expect(song.content).toBe('<p>Lyrics</p>')
  const v = await revision()
  expect((await editor(`/songs/${song.id}`, 'PUT', { ...draft, title: 'Updated' })).status).toBe(200)
  expect(await revision()).not.toBe(v)
  expect((await library()).songs[0].title).toBe('Updated')
  expect((await editor(`/songs/${song.id}`, 'DELETE')).status).toBe(200)
  expect((await editor(`/categories/${categoryId}`, 'DELETE')).status).toBe(200)

  const auditSchema = auditPageSchema
  const audit = await editor('/audit?limit=20')
  expect(audit.status).toBe(200)
  const page = auditSchema.parse(await audit.json())
  expect(page.entries.map((entry) => entry.action)).toEqual([
    'category.delete', 'song.delete', 'song.update', 'song.create', 'category.create',
  ])
  expect(page.entries.every((entry) => entry.actor === 'editor@example.se')).toBe(true)
  expect(page.entries.find((entry) => entry.action === 'song.update')?.changes).toEqual([{ field: 'title', before: 'Test song', after: 'Updated' }])
  expect(page.entries.find((entry) => entry.action === 'song.create')?.entityId).toBe(song.id)
  expect(page.nextBefore).toBeNull()

  const firstPage = auditPageSchema.parse(await (await editor('/audit?limit=2')).json())
  expect(firstPage.entries).toHaveLength(2)
  expect(firstPage.nextBefore).toBe(firstPage.entries[1].id)
  const secondPage = auditPageSchema.parse(await (await editor(`/audit?limit=2&before=${firstPage.nextBefore}`)).json())
  expect(secondPage.entries[0].action).toBe('song.update')
  expect((await request('/admin/api/audit')).status).toBe(401)
  expect((await editor('/audit?limit=0')).status).toBe(400)
})
