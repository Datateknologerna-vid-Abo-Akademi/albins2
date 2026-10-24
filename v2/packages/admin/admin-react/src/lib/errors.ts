import { ApiError, type FieldErrorMap } from '../api/client'

/** Human readable message for anything a mutation or query can throw. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message !== '') return error.message
  return 'Something went wrong. Try again.'
}

export function isValidationError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.isValidation
}

export function fieldErrorsOf(error: unknown): FieldErrorMap {
  return error instanceof ApiError ? error.fieldErrors : {}
}

/** True when an error carries one of the given API error codes. */
export function hasErrorCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof ApiError && codes.includes(error.code)
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}
