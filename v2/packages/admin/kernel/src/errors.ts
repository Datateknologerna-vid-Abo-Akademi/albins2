/**
 * Errors raised while composing an application, and HTTP errors that the
 * default error handler knows how to serialize.
 *
 * Composition problems are collected and reported together so a developer sees
 * every missing or duplicate service at once instead of fixing them one per run.
 */

export class CompositionError extends Error {
  readonly code = 'COMPOSITION_ERROR'
  readonly issues: readonly string[]

  constructor(issues: readonly string[]) {
    super(`Application composition failed:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`)
    this.name = 'CompositionError'
    this.issues = issues
  }
}

export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.details = details
  }
}
