import { zValidator } from '@hono/zod-validator'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { auditQuerySchema, categoryInputSchema, idParamSchema, songInputSchema } from '../../shared/schemas'
import { auditLog, categories, songs } from '../db/schema'
import type { AppEnv } from '../env'
import { verifyEditor } from '../middleware/access'
import { auditValues, describeChanges, newRowId, readAudit } from '../services/audit'
import { foreignKeyError, libraryDb, readLibrary, sanitizeSong } from '../services/library'

const songBody = zValidator('json', songInputSchema, (result, c) => {
  if (!result.success) return c.json({ error: result.error.issues[0]?.message ?? 'Invalid song.' }, 400)
})
const categoryBody = zValidator('json', categoryInputSchema, (result, c) => {
  if (!result.success) return c.json({ error: result.error.issues[0]?.message ?? 'Invalid category.' }, 400)
})
const idParam = zValidator('param', idParamSchema, (result, c) => {
  if (!result.success) return c.json({ error: 'Invalid ID.' }, 400)
})
const auditQuery = zValidator('query', auditQuerySchema, (result, c) => {
  if (!result.success) return c.json({ error: 'Invalid log query.' }, 400)
})

const songFields = ['title', 'categoryId', 'author', 'melody', 'content', 'pageNumber', 'negativePageNumber', 'order'] as const
const categoryFields = ['name', 'order'] as const

export const adminApi = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    const token = c.req.header('Cf-Access-Jwt-Assertion')
    if (!token) return c.json({ error: 'Sign in through Cloudflare Access.' }, 401)
    const editor = await verifyEditor(token, c.env.ACCESS_TEAM_DOMAIN, c.env.ACCESS_AUD)
    if (!editor) {
      return c.json({ error: 'Editor access was not verified.' }, 403)
    }
    c.set('editor', editor)
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('Origin') !== new URL(c.req.url).origin) {
      return c.json({ error: 'Editor writes must come from this site.' }, 403)
    }
    await next()
  })
  .use('*', bodyLimit({ maxSize: 2_000_000 }))
  .get('/library', async (c) => c.json(await readLibrary(libraryDb(c.env.DB))))
  .get('/audit', auditQuery, async (c) => {
    const query = c.req.valid('query')
    const limit = Math.min(Math.max(Number(query.limit ?? 50) || 50, 1), 200)
    const before = query.before ? Number(query.before) : undefined
    return c.json(await readAudit(libraryDb(c.env.DB), { before, limit }))
  })
  .post('/songs', songBody, async (c) => {
    const values = sanitizeSong(c.req.valid('json'))
    const db = libraryDb(c.env.DB)
    try {
      await db.batch([
        db.insert(songs).values(values),
        db.insert(auditLog).values(auditValues(c.var.editor, 'song.create', values.title, newRowId(), [])),
      ])
      return c.json({ ok: true as const }, 201)
    } catch (error) {
      if (foreignKeyError(error)) return c.json({ error: 'The selected category no longer exists.' }, 409)
      throw error
    }
  })
  .put('/songs/:id', idParam, songBody, async (c) => {
    const id = Number(c.req.valid('param').id)
    const values = sanitizeSong(c.req.valid('json'))
    const db = libraryDb(c.env.DB)
    const [before] = await db.select().from(songs).where(eq(songs.id, id))
    if (!before) return c.json({ error: 'Song not found.' }, 404)
    const changes = describeChanges(before, values, songFields)
    if (changes.length === 0) return c.json({ ok: true as const })
    try {
      await db.batch([
        db.update(songs).set(values).where(eq(songs.id, id)),
        db.insert(auditLog).values(auditValues(c.var.editor, 'song.update', values.title, id, changes)),
      ])
      return c.json({ ok: true as const })
    } catch (error) {
      if (foreignKeyError(error)) return c.json({ error: 'The selected category no longer exists.' }, 409)
      throw error
    }
  })
  .delete('/songs/:id', idParam, async (c) => {
    const id = Number(c.req.valid('param').id)
    const db = libraryDb(c.env.DB)
    const [before] = await db.select().from(songs).where(eq(songs.id, id))
    if (!before) return c.json({ error: 'Song not found.' }, 404)
    await db.batch([
      db.delete(songs).where(eq(songs.id, id)),
      db.insert(auditLog).values(auditValues(c.var.editor, 'song.delete', before.title, id, [])),
    ])
    return c.json({ ok: true as const })
  })
  .post('/categories', categoryBody, async (c) => {
    const values = c.req.valid('json')
    const db = libraryDb(c.env.DB)
    await db.batch([
      db.insert(categories).values(values),
      db.insert(auditLog).values(auditValues(c.var.editor, 'category.create', values.name, newRowId(), [])),
    ])
    return c.json({ ok: true as const }, 201)
  })
  .put('/categories/:id', idParam, categoryBody, async (c) => {
    const id = Number(c.req.valid('param').id)
    const values = c.req.valid('json')
    const db = libraryDb(c.env.DB)
    const [before] = await db.select().from(categories).where(eq(categories.id, id))
    if (!before) return c.json({ error: 'Category not found.' }, 404)
    const changes = describeChanges(before, values, categoryFields)
    if (changes.length === 0) return c.json({ ok: true as const })
    await db.batch([
      db.update(categories).set(values).where(eq(categories.id, id)),
      db.insert(auditLog).values(auditValues(c.var.editor, 'category.update', values.name, id, changes)),
    ])
    return c.json({ ok: true as const })
  })
  .delete('/categories/:id', idParam, async (c) => {
    const id = Number(c.req.valid('param').id)
    const db = libraryDb(c.env.DB)
    const [before] = await db.select().from(categories).where(eq(categories.id, id))
    if (!before) return c.json({ error: 'Category not found.' }, 404)
    try {
      await db.batch([
        db.delete(categories).where(eq(categories.id, id)),
        db.insert(auditLog).values(auditValues(c.var.editor, 'category.delete', before.name, id, [])),
      ])
      return c.json({ ok: true as const })
    } catch (error) {
      if (foreignKeyError(error)) return c.json({ error: 'Move or delete its songs before deleting this category.' }, 409)
      throw error
    }
  })
