/**
 * Typed service tokens.
 *
 * A token is a frozen object with a phantom type parameter, so two tokens for
 * the same shape are still incompatible. Tokens are compared by identity,
 * which makes service resolution a Map lookup rather than a string scan.
 */

export interface Token<T> {
  readonly kind: 'albins-admin.token'
  readonly name: string
  /** Phantom marker. Never present at runtime. Covariant on purpose. */
  readonly __type?: T
}

export function token<T>(name: string): Token<T> {
  if (name.trim() === '') throw new Error('token() requires a non-empty name')
  return Object.freeze({ kind: 'albins-admin.token', name }) as Token<T>
}

export function isToken(value: unknown): value is Token<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === 'albins-admin.token'
  )
}
