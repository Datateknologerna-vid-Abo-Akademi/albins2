import type { JsonRecord } from '@albins/admin-contracts'

/** Read a row's primary key using the resource's declared id field. */
export function getRowId(row: JsonRecord | undefined | null, idField: string): string | null {
  if (!row) return null
  const value = row[idField]
  if (typeof value === 'string' && value !== '') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

export function getRowTitle(row: JsonRecord | undefined | null, titleField: string, idField: string): string {
  if (!row) return 'Untitled'
  const value = row[titleField]
  if (typeof value === 'string' && value.trim() !== '') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  const fallback = getRowId(row, idField)
  return fallback === null ? 'Untitled' : fallback
}
