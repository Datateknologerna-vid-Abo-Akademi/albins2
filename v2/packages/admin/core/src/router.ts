import type { AppEnv } from '@albins/admin-kernel'
import { HttpError } from '@albins/admin-kernel'
import type { Context, Hono } from 'hono'
import { and, asc, count, desc, eq, like, or, type SQL } from 'drizzle-orm'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { FieldMeta, JsonRecord, ListResult, OptionsResult } from '@albins/admin-contracts'
import { requireRequestIdentity, requireRequestLocale, scopeOf } from './context.js'
import { inferFields, isSensitiveField, tableColumns } from './field-meta.js'
import { dataResponse, methodNotAllowedResponse, validationFailure } from './http.js'
import type { AdminRegistry } from './registry.js'
import type { ResourceContext, ResourceDefinition, Row } from './resource.js'
import { defaultSerializeMany } from './serialize.js'
import { databaseToken } from './tokens.js'
import {
  isJsonRecord,
  parseId,
  parseResourceFields,
  withCreateDefaults,
  withUpdateDefaults,
} from './validation.js'

const ADMIN_BASE = '/api/admin'
const DEFAULT_PAGE_SIZE = 25
const MAX_PAGE_SIZE = 100
/** D1 caps LIKE patterns at 50 bytes, so the user-supplied part stays well below it. */
const MAX_SEARCH_BYTES = 40
const MAX_FILTERS = 20

const FILTERABLE_TYPES = new Set([
  'text',
  'textarea',
  'email',
  'select',
  'number',
  'boolean',
  'relation',
])

/**
 * Mounts the whole admin JSON API. Every route resolves the session from the
 * request scope (the middleware ran once), enforces the resource permission and
 * returns the `{ data }` / `{ error }` envelope.
 */
export function installAdminRoutes(app: Hono<AppEnv>, registry: AdminRegistry): void {
  app.get(`${ADMIN_BASE}/meta`, (c) => {
    const identity = requireRequestIdentity(c)
    return dataResponse({
      resources: registry.metas(identity),
      nav: registry.nav(identity),
      user: identity.user,
      locales: registry.locales,
      defaultLocale: registry.defaultLocale,
    })
  })

  app.get(`${ADMIN_BASE}/resources/:resource`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    assertPermission(context, definition.permissions.view)
    const params = new URL(c.req.url).searchParams
    const page = readPositiveInt(params, 'page', 1)
    const pageSize = Math.min(readPositiveInt(params, 'pageSize', DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE)
    const q = readSearchQuery(params)
    const sort = params.get('sort') ?? definition.list.defaultSort?.field
    const dir = readDirection(params, definition.list.defaultSort?.dir ?? 'asc')
    if (sort !== undefined && !definition.list.sortable.includes(sort)) {
      throw validationFailure({
        sort: [`Sortable fields are: ${definition.list.sortable.join(', ') || '(none)'}`],
      })
    }
    const where = buildWhere(definition, params, q, context.locale)
    const table = definition.table
    const totalRows = (await context.db
      .select({ value: count() })
      .from(table)
      .where(where)) as unknown as Array<{ value: number }>
    const total = Number(totalRows[0]?.value ?? 0)
    const order = resolveOrder(definition, sort, dir)
    const rows = (await context.db
      .select()
      .from(table)
      .where(where)
      .orderBy(order)
      .limit(pageSize)
      .offset((page - 1) * pageSize)) as unknown as Row[]
    const serialized = await serializeRows(definition, rows, context)
    const result: ListResult = { rows: serialized, total, page, pageSize }
    return dataResponse(result)
  })
  app.post(`${ADMIN_BASE}/resources/:resource`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    assertPermission(context, definition.permissions.create)
    const input = await readJsonBody(c)
    const parsedCreate = await parseCreate(definition, input, context)
    if (definition.localized) {
      // The locale is decided by the request, never by the client body.
      parsedCreate[definition.localeField] = context.locale
    }
    const values = withCreateDefaults(definition, parsedCreate)
    await definition.hooks?.beforeCreate?.(values, input, context)
    const inserted = (await context.db
      .insert(definition.table)
      .values(values as never)
      .returning()) as unknown as Row[]
    const row = inserted[0]
    if (!row) throw new HttpError(500, 'INTERNAL_ERROR', 'Insert did not return a row')
    await definition.hooks?.afterCreate?.(row, input, context)
    const serialized = await serializeRows(definition, [row], context)
    return dataResponse(serialized[0], 201)
  })
  app.all(`${ADMIN_BASE}/resources/:resource`, () =>
    methodNotAllowedResponse(['GET', 'POST']),
  )

  app.get(`${ADMIN_BASE}/resources/:resource/options`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    assertPermission(context, definition.permissions.view)
    const params = new URL(c.req.url).searchParams
    const q = readSearchQuery(params)
    const columns = tableColumns(definition.table)
    const idColumn = columns[definition.idField]
    const titleColumn = columns[definition.titleField]
    if (!idColumn || !titleColumn) {
      throw new HttpError(500, 'INTERNAL_ERROR', 'Resource is missing its id or title field')
    }
    const selection: Record<string, SQLiteColumn> = {
      value: idColumn,
      label: titleColumn,
    }
    const conditions: SQL[] = []
    if (q !== '') conditions.push(like(titleColumn, `%${q}%`))
    if (definition.localized) {
      const localeColumn = columns[definition.localeField]
      if (localeColumn) conditions.push(eq(localeColumn, context.locale as never))
    }
    const rows = (await context.db
      .select(selection)
      .from(definition.table)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(titleColumn))
      .limit(50)) as unknown as Array<{ value: unknown; label: unknown }>
    const options: OptionsResult = {
      options: rows.map((row) => ({
        value: String(row.value),
        label: row.label === null || row.label === undefined ? String(row.value) : String(row.label),
      })),
    }
    return dataResponse(options)
  })
  app.all(`${ADMIN_BASE}/resources/:resource/options`, () =>
    methodNotAllowedResponse(['GET']),
  )

  app.get(`${ADMIN_BASE}/resources/:resource/:id`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    assertPermission(context, definition.permissions.view)
    const row = await findRow(definition, context, c.req.param('id'))
    const serialized = await serializeRows(definition, [row], context)
    return dataResponse(serialized[0])
  })
  app.patch(`${ADMIN_BASE}/resources/:resource/:id`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    assertPermission(context, definition.permissions.update)
    const current = await findRow(definition, context, c.req.param('id'))
    const input = await readJsonBody(c)
    if (definition.localized) assertLocaleUnchanged(definition, input, current, context)
    const parsedUpdate = await parseUpdate(definition, input, context)
    if (definition.localized && parsedUpdate[definition.localeField] !== undefined) {
      const next = parsedUpdate[definition.localeField]
      if (String(next) !== String(current[definition.localeField])) {
        throw localeImmutableError(definition)
      }
    }
    const changes = withUpdateDefaults(definition, parsedUpdate)
    await definition.hooks?.beforeUpdate?.(changes, current, input, context)
    const updated = (await context.db
      .update(definition.table)
      .set(changes as never)
      .where(eq(tableColumns(definition.table)[definition.idField] as SQLiteColumn, parseId(definition, c.req.param('id')) as never))
      .returning()) as unknown as Row[]
    const row = updated[0]
    if (!row) throw new HttpError(404, 'NOT_FOUND', 'Record not found')
    await definition.hooks?.afterUpdate?.(row, current, input, context)
    const serialized = await serializeRows(definition, [row], context)
    return dataResponse(serialized[0])
  })
  app.delete(`${ADMIN_BASE}/resources/:resource/:id`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    assertPermission(context, definition.permissions.delete)
    const row = await findRow(definition, context, c.req.param('id'))
    await definition.hooks?.beforeDelete?.(row, context)
    await context.db
      .delete(definition.table)
      .where(eq(tableColumns(definition.table)[definition.idField] as SQLiteColumn, parseId(definition, c.req.param('id')) as never))
    await definition.hooks?.afterDelete?.(row, context)
    return dataResponse({ ok: true })
  })
  app.post(`${ADMIN_BASE}/resources/:resource/:id/actions/:action`, async (c) => {
    const definition = requireResource(registry, c.req.param('resource'))
    const context = resourceContext(c, registry)
    const actionName = c.req.param('action')
    const action = definition.actions.find((entry) => entry.name === actionName)
    if (!action) throw new HttpError(404, 'NOT_FOUND', 'Action not found')
    assertPermission(context, action.permission)
    const row = await findRow(definition, context, c.req.param('id'))
    const handler = definition.runAction?.[actionName]
    if (!handler) throw new HttpError(404, 'NOT_FOUND', 'Action not found')
    const updated = await handler({ ...context, row, action: actionName })
    const serialized = await serializeRows(definition, [updated], context)
    return dataResponse(serialized[0])
  })
  app.all(`${ADMIN_BASE}/resources/:resource/:id/actions/:action`, () =>
    methodNotAllowedResponse(['POST']),
  )
  app.all(`${ADMIN_BASE}/resources/:resource/:id`, () =>
    methodNotAllowedResponse(['GET', 'PATCH', 'DELETE']),
  )
}

function requireResource(
  registry: AdminRegistry,
  name: string | undefined,
): ResourceDefinition {
  const definition = name === undefined ? undefined : registry.get(name)
  if (!definition) {
    throw new HttpError(404, 'RESOURCE_NOT_FOUND', `Unknown resource "${name ?? ''}"`)
  }
  return definition
}

function resourceContext(c: Context<AppEnv>, registry: AdminRegistry): ResourceContext {
  return {
    db: c.get('scope').get(databaseToken),
    scope: scopeOf(c),
    identity: requireRequestIdentity(c),
    registry,
    locale: requireRequestLocale(c),
  }
}

function localeImmutableError(definition: ResourceDefinition): HttpError {
  return validationFailure({
    [definition.localeField]: [
      'Cannot change the locale of an existing row; create a new row in the target locale',
    ],
  })
}

function assertLocaleUnchanged(
  definition: ResourceDefinition,
  input: JsonRecord,
  current: Row,
  context: ResourceContext,
): void {
  if (!Object.prototype.hasOwnProperty.call(input, definition.localeField)) return
  const provided = input[definition.localeField]
  const currentLocale =
    typeof current[definition.localeField] === 'string'
      ? current[definition.localeField]
      : context.locale
  if (provided !== currentLocale) throw localeImmutableError(definition)
}

function assertPermission(context: ResourceContext, permission: string): void {
  if (!context.identity.has(permission)) {
    throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to do that')
  }
}

/**
 * D1 rejects LIKE patterns longer than 50 bytes. Reject over-long searches with
 * a clean 422 instead of letting the database error turn into a 500.
 */
function readSearchQuery(params: URLSearchParams): string {
  const raw = params.get('q')?.trim() ?? ''
  if (new TextEncoder().encode(raw).length > MAX_SEARCH_BYTES) {
    throw validationFailure({
      q: [`Search is limited to ${MAX_SEARCH_BYTES} bytes`],
    })
  }
  return raw
}

function readPositiveInt(params: URLSearchParams, name: string, fallback: number): number {
  const raw = params.get(name)
  if (raw === null || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw validationFailure({ [name]: ['Enter a positive integer'] })
  }
  return value
}

function readDirection(params: URLSearchParams, fallback: 'asc' | 'desc'): 'asc' | 'desc' {
  const raw = params.get('dir')
  if (raw === null || raw === '') return fallback
  if (raw !== 'asc' && raw !== 'desc') {
    throw validationFailure({ dir: ['Enter "asc" or "desc"'] })
  }
  return raw
}

function buildWhere(
  definition: ResourceDefinition,
  params: URLSearchParams,
  q: string,
  locale: string,
): SQL | undefined {
  const fields = inferFields(
    definition.table,
    definition.fields,
    definition.virtualFields,
  )
  const byName = new Map<string, { meta: FieldMeta; column?: SQLiteColumn }>(
    fields.map((field) => [field.name, { meta: field.meta, column: field.column }]),
  )
  const conditions: SQL[] = []
  if (definition.localized) {
    const localeColumn = byName.get(definition.localeField)?.column
    if (!localeColumn) {
      throw new HttpError(500, 'INTERNAL_ERROR', 'Localized resource has no locale column')
    }
    conditions.push(eq(localeColumn, locale as never))
  }
  if (q !== '') {
    const searchable: SQL[] = []
    for (const name of definition.list.searchable) {
      const column = byName.get(name)?.column
      if (column) searchable.push(like(column, `%${q}%`))
    }
    if (searchable.length > 0) {
      const combined = or(...searchable)
      if (combined) conditions.push(combined)
    }
  }
  const filters = new Map<string, { raw: string; key: string }>()
  for (const [key, raw] of params.entries()) {
    if (!key.startsWith('filter.')) continue
    const fieldName = key.slice('filter.'.length)
    if (!filters.has(fieldName)) filters.set(fieldName, { raw, key })
  }
  if (filters.size > MAX_FILTERS) {
    throw validationFailure({ filter: [`At most ${MAX_FILTERS} filters are allowed`] })
  }
  for (const [fieldName, filter] of filters) {
    const field = byName.get(fieldName)
    if (!field || field.meta.hidden || isSensitiveField(fieldName)) {
      throw validationFailure({ [filter.key]: ['Unknown filter field'] })
    }
    if (field.meta.type === 'relation' && field.meta.multiple) {
      throw validationFailure({
        [filter.key]: ['Filtering by multiple relations is not supported'],
      })
    }
    if (field.meta.virtual) {
      throw validationFailure({
        [filter.key]: [`Filtering is not supported for computed field "${fieldName}"`],
      })
    }
    if (field.column === undefined) {
      throw validationFailure({ [filter.key]: ['Unknown filter field'] })
    }
    if (!FILTERABLE_TYPES.has(field.meta.type)) {
      throw validationFailure({
        [filter.key]: [`Filtering is not supported for ${field.meta.type} fields`],
      })
    }
    conditions.push(eq(field.column, coerceFilterValue(field.meta, field.column, filter.raw) as never))
  }
  return conditions.length === 0 ? undefined : and(...conditions)
}

function coerceFilterValue(meta: FieldMeta, column: SQLiteColumn, raw: string): unknown {
  if (meta.type === 'relation') return String(raw)
  if (meta.type === 'number') {
    const value = Number(raw)
    if (!Number.isFinite(value)) return raw
    return value
  }
  if (meta.type === 'boolean') {
    if (raw === 'true' || raw === '1') return true
    if (raw === 'false' || raw === '0') return false
    return raw
  }
  if (column.dataType === 'boolean') return raw === 'true' || raw === '1'
  if (column.dataType === 'number') {
    const value = Number(raw)
    return Number.isFinite(value) ? value : raw
  }
  return raw
}

function resolveOrder(
  definition: ResourceDefinition,
  sort: string | undefined,
  dir: 'asc' | 'desc',
): SQL {
  const columns = tableColumns(definition.table)
  const field = sort ?? definition.idField
  const column = columns[field] ?? (columns[definition.idField] as SQLiteColumn)
  return dir === 'desc' ? desc(column) : asc(column)
}

async function findRow(
  definition: ResourceDefinition,
  context: ResourceContext,
  rawId: string,
): Promise<Row> {
  const columns = tableColumns(definition.table)
  const column = columns[definition.idField]
  if (!column) throw new HttpError(500, 'INTERNAL_ERROR', 'Resource has no id column')
  const conditions: SQL[] = [eq(column, parseId(definition, rawId) as never)]
  if (definition.localized) {
    const localeColumn = columns[definition.localeField]
    if (!localeColumn) {
      throw new HttpError(500, 'INTERNAL_ERROR', 'Localized resource has no locale column')
    }
    // Rows of another locale are invisible: no cross-locale reads, updates,
    // deletes or action calls even with a known id.
    conditions.push(eq(localeColumn, context.locale as never))
  }
  const rows = (await context.db
    .select()
    .from(definition.table)
    .where(and(...conditions))
    .limit(1)) as unknown as Row[]
  const row = rows[0]
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Record not found')
  return row
}

async function serializeRows(
  definition: ResourceDefinition,
  rows: readonly Row[],
  context: ResourceContext,
): Promise<JsonRecord[]> {
  if (definition.serializeMany) return definition.serializeMany(rows, context)
  return defaultSerializeMany(definition, rows)
}

async function parseCreate(
  definition: ResourceDefinition,
  input: JsonRecord,
  context: ResourceContext,
): Promise<Record<string, unknown>> {
  if (definition.parseCreate) return definition.parseCreate(input, context)
  return parseResourceFields(definition, input, { partial: false })
}

async function parseUpdate(
  definition: ResourceDefinition,
  input: JsonRecord,
  context: ResourceContext,
): Promise<Record<string, unknown>> {
  if (definition.parseUpdate) return definition.parseUpdate(input, context)
  return parseResourceFields(definition, input, { partial: true })
}

async function readJsonBody(c: Context<AppEnv>): Promise<JsonRecord> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw validationFailure({ body: ['Invalid JSON body'] })
  }
  if (!isJsonRecord(raw)) throw validationFailure({ body: ['Expected a JSON object'] })
  return raw
}
