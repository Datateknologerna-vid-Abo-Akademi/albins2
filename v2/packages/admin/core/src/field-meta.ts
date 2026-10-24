import { getTableColumns } from 'drizzle-orm'
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core'
import type { FieldMeta, FieldOption, FieldType, RelationMeta } from '@albins/admin-contracts'

/**
 * Field metadata is inferred from the Drizzle table and then overridden by the
 * resource definition. The inference is deliberately conservative: anything the
 * renderer cannot edit is marked readonly, and the primary key is hidden.
 */

export type FieldOptionsSource = readonly FieldOption[] | (() => readonly FieldOption[])

export interface FieldOverride {
  type?: FieldType
  label?: string
  required?: boolean
  readonly?: boolean
  hidden?: boolean
  placeholder?: string
  help?: string
  options?: FieldOptionsSource
  /** Opaque renderer widget identifier; core never interprets it. */
  widget?: string
  relation?: { resource: string; multiple?: boolean }
  multiple?: boolean
  /** Accepted on create, never written back on update and never serialized. */
  createOnly?: boolean
  min?: number
  max?: number
  step?: number
}

export interface InferredField {
  name: string
  /** Present when the field maps to a real table column. */
  column?: SQLiteColumn
  meta: FieldMeta
}

/** `getTableColumns` with the generic table type erased. */
export function tableColumns(table: SQLiteTable): Record<string, SQLiteColumn> {
  return getTableColumns(table) as unknown as Record<string, SQLiteColumn>
}

export function primaryKeyField(
  columns: Record<string, SQLiteColumn>,
): { name: string; column: SQLiteColumn } {
  for (const [name, column] of Object.entries(columns)) {
    if (column.primary) return { name, column }
  }
  throw new Error('Resource table has no primary key column')
}

const TIMESTAMP_FIELD = /^(createdAt|updatedAt|created_at|updated_at)$/
const SENSITIVE_FIELD = /password|secret|token|salt|hash/i

/** True for field names that must never be serialized by the default serializer. */
export function isSensitiveField(name: string): boolean {
  return SENSITIVE_FIELD.test(name)
}

export function humanizeField(name: string): string {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (spaced === '') return name
  const lower = spaced.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

function inferType(name: string, column: SQLiteColumn): FieldType {
  const columnType = column.columnType
  if (columnType === 'SQLiteTextJson' || columnType === 'SQLiteBlobJson') return 'json'
  if (columnType === 'SQLiteBoolean') return 'boolean'
  if (columnType === 'SQLiteTimestamp') return 'datetime'
  if (
    columnType === 'SQLiteInteger' ||
    columnType === 'SQLiteReal' ||
    columnType === 'SQLiteNumeric' ||
    columnType === 'SQLiteNumericNumber' ||
    columnType === 'SQLiteNumericBigInt' ||
    columnType === 'SQLiteBigInt'
  ) {
    return 'number'
  }
  if (columnType === 'SQLiteBlobBuffer') return 'json'
  if (column.enumValues && Array.isArray(column.enumValues) && column.enumValues.length > 0) {
    return 'select'
  }
  if (name === 'email' || name === 'emailAddress') return 'email'
  return 'text'
}

function enumOptions(column: SQLiteColumn): FieldOption[] {
  const values = column.enumValues
  if (!Array.isArray(values)) return []
  return values.map((value) => ({ value: String(value), label: humanizeField(String(value)) }))
}

function resolveOptions(source: FieldOptionsSource | undefined): FieldOption[] | undefined {
  if (source === undefined) return undefined
  const options = typeof source === 'function' ? source() : source
  return options.map((option) => ({ value: option.value, label: option.label }))
}

function relationMeta(override: FieldOverride): RelationMeta | undefined {
  if (override.relation === undefined) return undefined
  return {
    resource: override.relation.resource,
    multiple: override.relation.multiple ?? override.multiple ?? false,
  }
}

function baseMeta(name: string, column: SQLiteColumn | undefined): FieldMeta {
  if (column === undefined) {
    return { name, label: humanizeField(name), type: 'text', required: false }
  }
  const type = inferType(name, column)
  const meta: FieldMeta = {
    name,
    label: humanizeField(name),
    type,
    required: false,
  }
  if (column.primary) {
    meta.hidden = true
    meta.readonly = true
  }
  if (TIMESTAMP_FIELD.test(name)) meta.readonly = true
  if (column.generated !== undefined) meta.readonly = true
  if (type === 'select') {
    const options = enumOptions(column)
    if (options.length > 0) meta.options = options
  }
  meta.required =
    column.notNull && !column.hasDefault && !column.primary && column.generated === undefined
  return meta
}

/**
 * Builds the field list for a resource: every table column first (in table
 * order), then any pseudo field that only exists as an override, such as a
 * create-only password or a many-to-many relation.
 */
export function inferFields(
  table: SQLiteTable,
  overrides: Record<string, FieldOverride> = {},
  virtualFields: Record<string, FieldOverride> = {},
): InferredField[] {
  const columns = tableColumns(table)
  const fields: InferredField[] = []
  for (const [name, column] of Object.entries(columns)) {
    const override = overrides[name] ?? {}
    const meta = baseMeta(name, column)
    applyOverride(meta, override)
    if (override.required !== undefined) meta.required = override.required
    else if (meta.hidden || meta.readonly) meta.required = false
    fields.push({ name, column, meta })
  }
  for (const [name, override] of Object.entries(overrides)) {
    if (columns[name] !== undefined) continue
    const meta = baseMeta(name, undefined)
    applyOverride(meta, override)
    if (override.required !== undefined) meta.required = override.required
    else if (meta.hidden || meta.readonly) meta.required = false
    fields.push({ name, meta })
  }
  for (const [name, override] of Object.entries(virtualFields)) {
    if (columns[name] !== undefined) continue
    const meta = baseMeta(name, undefined)
    applyOverride(meta, override)
    meta.virtual = true
    // Computed values are never writable, even if an override says otherwise.
    meta.readonly = true
    // Computed values are supplied by serializeMany; they are never required
    // input and never written by the generic parser.
    meta.required = false
    fields.push({ name, meta })
  }
  return fields
}

function applyOverride(meta: FieldMeta, override: FieldOverride): void {
  if (override.type !== undefined) meta.type = override.type
  if (override.label !== undefined) meta.label = override.label
  if (override.readonly !== undefined) meta.readonly = override.readonly
  if (override.hidden !== undefined) meta.hidden = override.hidden
  if (override.placeholder !== undefined) meta.placeholder = override.placeholder
  if (override.help !== undefined) meta.help = override.help
  if (override.multiple !== undefined) meta.multiple = override.multiple
  if (override.createOnly !== undefined) meta.createOnly = override.createOnly
  if (override.min !== undefined) meta.min = override.min
  if (override.max !== undefined) meta.max = override.max
  if (override.step !== undefined) meta.step = override.step
  if (override.widget !== undefined) meta.widget = override.widget
  const options = resolveOptions(override.options)
  if (options !== undefined) meta.options = options
  const relation = relationMeta(override)
  if (relation !== undefined) {
    meta.relation = relation
    meta.multiple = relation.multiple
  }
}

export function fieldMetas(
  table: SQLiteTable,
  overrides: Record<string, FieldOverride> = {},
  virtualFields: Record<string, FieldOverride> = {},
): FieldMeta[] {
  return inferFields(table, overrides, virtualFields).map((field) => field.meta)
}
