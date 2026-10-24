import type { JsonRecord, JsonValue } from '@albins/admin-contracts'
import { isSensitiveField, tableColumns } from './field-meta.js'
import type { ResourceDefinition, Row } from './resource.js'

/**
 * Default serialization: every table column except sensitive ones, with dates
 * as ISO 8601 strings and bigints/numeric wrappers as JSON primitives. Password
 * hashes, session tokens and similar columns never reach the wire.
 */
export function defaultSerializeRow(definition: ResourceDefinition, row: Row): JsonRecord {
  const output: JsonRecord = {}
  for (const name of Object.keys(tableColumns(definition.table))) {
    if (isSensitiveField(name)) continue
    const value = toJsonValue(row[name])
    if (value !== undefined) output[name] = value
  }
  return output
}

export function defaultSerializeMany(
  definition: ResourceDefinition,
  rows: readonly Row[],
): JsonRecord[] {
  return rows.map((row) => defaultSerializeRow(definition, row))
}

export function toJsonValue(value: unknown): JsonValue | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (typeof value === 'bigint') return Number(value)
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) {
    return value.map((entry) => toJsonValue(entry) ?? null)
  }
  if (typeof value === 'object') {
    const record: { [key: string]: JsonValue } = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const converted = toJsonValue(entry)
      if (converted !== undefined) record[key] = converted
    }
    return record
  }
  return undefined
}
