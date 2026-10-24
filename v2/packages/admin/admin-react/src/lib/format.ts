import type { FieldMeta, JsonValue } from '@albins/admin-contracts'

/** Shown where a value is absent. Deliberately words, not a dash glyph. */
export const NOT_SET = 'Not set'

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const numberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 })

function toDate(value: unknown): Date | null {
  if (typeof value === 'number') {
    const fromNumber = new Date(value)
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const fromString = new Date(value)
    return Number.isNaN(fromString.getTime()) ? null : fromString
  }
  return null
}

export function formatDate(value: unknown): string {
  const date = toDate(value)
  return date === null ? (typeof value === 'string' ? value : NOT_SET) : dateFormatter.format(date)
}

export function formatDateTime(value: unknown): string {
  const date = toDate(value)
  return date === null ? (typeof value === 'string' ? value : NOT_SET) : dateTimeFormatter.format(date)
}

export function isEmptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  )
}

/** Plain-text excerpt for rich text fields, never the HTML markup. */
export function summarizeRichText(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') return NOT_SET
  const text = value
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
  if (text === '') return NOT_SET
  return text.length > 140 ? `${text.slice(0, 137)}...` : text
}

/** Human summary for structured fields, never the raw JSON document. */
export function summarizeStructuredValue(value: unknown): string {
  if (isEmptyValue(value)) return NOT_SET
  if (Array.isArray(value)) return `${value.length} ${value.length === 1 ? 'item' : 'items'}`
  if (typeof value === 'object' && value !== null) {
    const count = Object.keys(value).length
    return `${count} ${count === 1 ? 'field' : 'fields'}`
  }
  return String(value)
}

/** Human summary for a nav widget value, which is serialized JSON. */
export function summarizeNavValue(value: unknown): string {
  if (isEmptyValue(value)) return NOT_SET
  let items: unknown = value
  if (typeof value === 'string') {
    try {
      items = JSON.parse(value)
    } catch {
      return NOT_SET
    }
  }
  if (Array.isArray(items)) return `${items.length} ${items.length === 1 ? 'item' : 'items'}`
  return NOT_SET
}

function optionLabel(field: FieldMeta, value: unknown): string | null {
  const option = field.options?.find((candidate) => candidate.value === String(value))
  return option?.label ?? null
}

/**
 * Human readable cell/detail text for one field value.
 * Dates are localized, booleans read as words, select values read as labels.
 */
export function formatFieldValue(value: JsonValue | undefined, field?: FieldMeta): string {
  if (isEmptyValue(value)) return NOT_SET

  if (field) {
    if (field.widget === 'richtext') return summarizeRichText(value)
    if (field.widget === 'nav') return summarizeNavValue(value)
    switch (field.type) {
      case 'boolean':
        return value === true ? 'Yes' : 'No'
      case 'select': {
        const values = Array.isArray(value) ? value : [value]
        const labels = values.map((entry) => optionLabel(field, entry) ?? String(entry))
        return labels.join(', ')
      }
      case 'date':
        return formatDate(value)
      case 'datetime':
        return formatDateTime(value)
      case 'number': {
        const numeric = typeof value === 'number' ? value : Number(value)
        return Number.isFinite(numeric) ? numberFormatter.format(numeric) : String(value)
      }
      case 'json':
        return summarizeStructuredValue(value)
      case 'relation':
      case 'textarea':
      case 'text':
      case 'email':
      case 'password':
        break
    }
  }

  if (Array.isArray(value)) {
    return value.map((entry) => (typeof entry === 'object' ? JSON.stringify(entry) : String(entry))).join(', ')
  }
  if (typeof value === 'object' && value !== null) return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

/** Raw value text for inputs, without localization. */
export function rawValue(value: JsonValue | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** ISO 8601 to a `datetime-local` input value in the browser time zone. */
export function toDateTimeInputValue(value: unknown): string {
  const date = toDate(value)
  if (date === null) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** ISO 8601 to a `date` input value in the browser time zone. */
export function toDateInputValue(value: unknown): string {
  const date = toDate(value)
  if (date === null) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** `datetime-local` input value to an ISO 8601 UTC string. */
export function fromDateTimeInputValue(value: string): string | null {
  if (value.trim() === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** `date` input value to an ISO 8601 UTC string at local midnight. */
export function fromDateInputValue(value: string): string | null {
  if (value.trim() === '') return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function formatCount(value: number): string {
  return numberFormatter.format(value)
}
