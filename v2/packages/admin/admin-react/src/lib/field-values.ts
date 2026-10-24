import type { FieldMeta, JsonValue } from '@albins/admin-contracts'
import { fromDateInputValue, fromDateTimeInputValue, toDateInputValue, toDateTimeInputValue } from './format'

/** What a controlled form input holds for one field. */
export type FormValue = string | boolean | string[]

export type FormValues = Record<string, FormValue>

export type FieldErrorState = Record<string, string>

export interface FieldConversion {
  /** The value to put in the request body. */
  value?: JsonValue
  /** Set when the input cannot be converted, for example invalid JSON. */
  error?: string
}

export function emptyFormValue(field: FieldMeta): FormValue {
  if (field.type === 'boolean') return false
  if (field.multiple) return []
  return ''
}

/** Build the initial controlled value for a field from a row or empty state. */
export function toFormValue(field: FieldMeta, raw: JsonValue | undefined): FormValue {
  if (field.type === 'boolean') return raw === true
  if (field.multiple) {
    if (Array.isArray(raw)) return raw.map((entry) => String(entry))
    if (raw === null || raw === undefined || raw === '') return []
    return [String(raw)]
  }
  if (field.type === 'datetime') return toDateTimeInputValue(raw)
  if (field.type === 'date') return toDateInputValue(raw)
  if (field.type === 'json') {
    if (raw === null || raw === undefined || raw === '') return ''
    return typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2)
  }
  if (raw === null || raw === undefined) return ''
  return String(raw)
}

export function initialFormValues(fields: readonly FieldMeta[], row?: Record<string, JsonValue>): FormValues {
  const values: FormValues = {}
  for (const field of fields) {
    values[field.name] = toFormValue(field, row?.[field.name])
  }
  return values
}

/**
 * Convert one input value to the JSON value the API expects.
 *
 * `mode: 'create'` omits empty optional values so database defaults apply.
 * `mode: 'edit'` sends `null` (or `[]` for multiple values) so a value can be
 * cleared.
 */
export function fromFormValue(field: FieldMeta, value: FormValue, mode: 'create' | 'edit'): FieldConversion {
  const isEmpty = value === '' || (Array.isArray(value) && value.length === 0)

  if (field.type === 'boolean') return { value: value === true }

  if (field.type === 'password') {
    if (typeof value !== 'string' || value === '') return {}
    return { value }
  }

  if (field.type === 'json') {
    if (typeof value !== 'string' || value.trim() === '') {
      return isEmpty && mode === 'edit' ? { value: null } : {}
    }
    try {
      return { value: JSON.parse(value) as JsonValue }
    } catch {
      return { error: 'Enter valid JSON.' }
    }
  }

  if (field.multiple) {
    if (Array.isArray(value)) return { value }
    return {}
  }

  if (field.type === 'datetime') {
    if (typeof value !== 'string') return {}
    if (value === '') return mode === 'edit' ? { value: null } : {}
    const iso = fromDateTimeInputValue(value)
    return iso === null ? { error: 'Enter a valid date and time.' } : { value: iso }
  }

  if (field.type === 'date') {
    if (typeof value !== 'string') return {}
    if (value === '') return mode === 'edit' ? { value: null } : {}
    const iso = fromDateInputValue(value)
    return iso === null ? { error: 'Enter a valid date.' } : { value: iso }
  }

  if (field.type === 'number') {
    if (typeof value !== 'string') return {}
    if (value.trim() === '') return mode === 'edit' ? { value: null } : {}
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return { error: 'Enter a number.' }
    return { value: numeric }
  }

  if (typeof value !== 'string') return {}
  if (value === '') return mode === 'edit' ? { value: null } : {}
  return { value }
}

export interface BuildPayloadResult {
  payload: Record<string, unknown>
  errors: FieldErrorState
}

/** Build a request body for every editable field, collecting client errors. */
export function buildPayload(
  fields: readonly FieldMeta[],
  values: FormValues,
  mode: 'create' | 'edit',
): BuildPayloadResult {
  const payload: Record<string, unknown> = {}
  const errors: FieldErrorState = {}

  for (const field of fields) {
    if (field.hidden || field.readonly) continue
    const conversion = fromFormValue(field, values[field.name] ?? emptyFormValue(field), mode)
    if (conversion.error !== undefined) {
      errors[field.name] = conversion.error
      continue
    }
    if (conversion.value !== undefined) payload[field.name] = conversion.value
  }

  return { payload, errors }
}

/** Client-side required check that runs before the request is sent. */
export function validateRequired(fields: readonly FieldMeta[], values: FormValues): FieldErrorState {
  const errors: FieldErrorState = {}
  for (const field of fields) {
    if (!field.required || field.readonly || field.hidden) continue
    if (field.type === 'boolean') continue
    const value = values[field.name]
    const empty =
      value === undefined ||
      value === '' ||
      (Array.isArray(value) && value.length === 0) ||
      (field.type === 'json' && typeof value === 'string' && value.trim() === '')
    if (empty) errors[field.name] = `${field.label} is required.`
  }
  return errors
}

export function isFormDirty(initial: FormValues, current: FormValues): boolean {
  const keys = new Set([...Object.keys(initial), ...Object.keys(current)])
  for (const key of keys) {
    const a = initial[key]
    const b = current[key]
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length || a.some((entry, index) => entry !== b[index])) return true
      continue
    }
    if (a !== b) return true
  }
  return false
}
