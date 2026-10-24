import type { FieldMeta, JsonRecord } from '@albins/admin-contracts'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'
import { inferFields } from './field-meta.js'
import { validationFailure } from './http.js'
import type { ResourceDefinition } from './resource.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface ParseOptions {
  partial: boolean
}

interface Coerced {
  ok: boolean
  value?: unknown
  errors?: string[]
}

/**
 * Generic validation and coercion driven by the inferred field metadata.
 * Resource-specific parsers build on this and add fields the table cannot
 * express, such as a create-only password.
 */
export function parseResourceFields(
  definition: ResourceDefinition,
  input: JsonRecord,
  options: ParseOptions,
): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  const details: Record<string, string[]> = {}
  for (const field of inferFields(definition.table, definition.fields)) {
    const column = field.column
    if (column === undefined) continue
    const meta = field.meta
    if (meta.hidden || meta.readonly || column.primary || column.generated !== undefined) continue
    if (options.partial && meta.createOnly) continue
    const provided = Object.prototype.hasOwnProperty.call(input, field.name)
    if (!provided) {
      if (!options.partial && meta.required) details[field.name] = ['This field is required']
      continue
    }
    const coerced = coerceValue(meta, column, input[field.name])
    if (!coerced.ok) {
      details[field.name] = coerced.errors ?? ['Invalid value']
      continue
    }
    values[field.name] = coerced.value
  }
  if (Object.keys(details).length > 0) throw validationFailure(details)
  return values
}

export function coerceValue(meta: FieldMeta, column: SQLiteColumn, raw: unknown): Coerced {
  if (raw === undefined) {
    return meta.required
      ? { ok: false, errors: ['This field is required'] }
      : { ok: true, value: undefined }
  }
  if (raw === null) {
    if (meta.required || column.notNull) {
      return { ok: false, errors: ['This field cannot be empty'] }
    }
    return { ok: true, value: null }
  }
  switch (meta.type) {
    case 'number': {
      const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
      if (!Number.isFinite(value)) return { ok: false, errors: ['Enter a number'] }
      if (meta.min !== undefined && value < meta.min) {
        return { ok: false, errors: [`Must be at least ${meta.min}`] }
      }
      if (meta.max !== undefined && value > meta.max) {
        return { ok: false, errors: [`Must be at most ${meta.max}`] }
      }
      return { ok: true, value }
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw }
      if (raw === 'true' || raw === '1' || raw === 1) return { ok: true, value: true }
      if (raw === 'false' || raw === '0' || raw === 0) return { ok: true, value: false }
      return { ok: false, errors: ['Enter true or false'] }
    }
    case 'datetime':
    case 'date': {
      if (typeof raw !== 'string' && typeof raw !== 'number') {
        return { ok: false, errors: ['Enter a valid date and time'] }
      }
      const date = new Date(raw)
      if (Number.isNaN(date.getTime())) return { ok: false, errors: ['Enter a valid date and time'] }
      return { ok: true, value: date }
    }
    case 'json': {
      return { ok: true, value: raw }
    }
    case 'select': {
      if (meta.multiple) {
        if (!Array.isArray(raw)) return { ok: false, errors: ['Enter a list of values'] }
        const values: string[] = []
        for (const entry of raw) {
          if (typeof entry !== 'string') return { ok: false, errors: ['Enter a list of values'] }
          if (meta.options && !meta.options.some((option) => option.value === entry)) {
            return { ok: false, errors: [`Unknown option "${entry}"`] }
          }
          values.push(entry)
        }
        return { ok: true, value: values }
      }
      if (typeof raw !== 'string') return { ok: false, errors: ['Choose an option'] }
      if (meta.options && !meta.options.some((option) => option.value === raw)) {
        return { ok: false, errors: [`Choose one of: ${meta.options.map((option) => option.value).join(', ')}`] }
      }
      return { ok: true, value: raw }
    }
    case 'relation': {
      if (meta.multiple) {
        if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
          return { ok: false, errors: ['Enter a list of ids'] }
        }
        return { ok: true, value: [...raw] as string[] }
      }
      if (typeof raw !== 'string') return { ok: false, errors: ['Enter an id'] }
      return { ok: true, value: raw }
    }
    case 'email': {
      if (typeof raw !== 'string') return { ok: false, errors: ['Enter an email address'] }
      const value = raw.trim().toLowerCase()
      if (value === '' && !meta.required) return { ok: true, value }
      if (!EMAIL_PATTERN.test(value)) return { ok: false, errors: ['Enter a valid email address'] }
      return { ok: true, value }
    }
    case 'password': {
      if (typeof raw !== 'string') return { ok: false, errors: ['Enter a password'] }
      return { ok: true, value: raw }
    }
    case 'text':
    case 'textarea':
    default: {
      if (typeof raw === 'number' || typeof raw === 'boolean') {
        return { ok: true, value: String(raw) }
      }
      if (typeof raw !== 'string') return { ok: false, errors: ['Enter a text value'] }
      if (meta.required && raw.trim() === '') {
        return { ok: false, errors: ['This field is required'] }
      }
      return { ok: true, value: raw }
    }
  }
}

/** Adds application-generated ids and timestamps to a create payload. */
export function withCreateDefaults(
  definition: ResourceDefinition,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...values }
  const fields = inferFields(definition.table, definition.fields)
  for (const field of fields) {
    if (field.column === undefined) continue
    if (field.meta.type !== 'datetime') continue
    if (result[field.name] === undefined && (field.name === 'createdAt' || field.name === 'updatedAt')) {
      result[field.name] = new Date()
    }
  }
  // Text ids are generated by the framework. Integer autoincrement ids (and
  // other database-generated ids) are left unset so SQLite generates them.
  // Assigning a UUID to an INTEGER PRIMARY KEY fails the insert.
  const idField = fields.find((field) => field.name === definition.idField)
  if (
    result[definition.idField] === undefined &&
    idField?.column !== undefined &&
    idField.column.dataType === 'string'
  ) {
    result[definition.idField] = crypto.randomUUID()
  }
  return result
}

/** Bumps `updatedAt` on an update payload when the table has that column. */
export function withUpdateDefaults(
  definition: ResourceDefinition,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...values }
  const fields = inferFields(definition.table, definition.fields)
  for (const field of fields) {
    if (field.column === undefined) continue
    if (field.name === 'updatedAt' && field.meta.type === 'datetime') result[field.name] = new Date()
  }
  return result
}

export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseId(definition: ResourceDefinition, raw: string): unknown {
  const column = inferFields(definition.table, definition.fields).find(
    (field) => field.name === definition.idField,
  )?.column
  if (!column) return raw
  const dataType = column.dataType
  if (dataType === 'number') {
    const value = Number(raw)
    return Number.isFinite(value) ? value : raw
  }
  if (dataType === 'boolean') return raw === 'true' || raw === '1'
  return raw
}
