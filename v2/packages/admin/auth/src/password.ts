import {
  base64ToBytes,
  bytesToBase64,
  encodeUtf8,
  randomBytes,
  timingSafeEqualBytes,
} from './crypto.js'

/**
 * PBKDF2-SHA-256 credentials.
 *
 * Stored format: `pbkdf2$<iterations>$<salt-b64>$<hash-b64>`. The iteration
 * count is part of the record so it can be raised later without invalidating
 * existing hashes.
 */

export const PBKDF2_ITERATIONS = 210_000
export const PASSWORD_MIN_LENGTH = 10
export const PASSWORD_MAX_LENGTH = 200
const SALT_BYTES = 16
const KEY_BITS = 256
const PREFIX = 'pbkdf2'

/**
 * A hash of a known non-credential string. Verifying against it when the email
 * does not exist keeps the response time close to a wrong-password attempt, so
 * login timing does not reveal whether an account exists.
 */
export const DUMMY_PASSWORD_HASH =
  'pbkdf2$210000$tG13sJggQFqCbZPUVLleNw==$vHBEugAZTumy0SMUodjuaerBRba8+n3KnhbNxZ/snW4='

export function passwordPolicyErrors(password: string): string[] {
  const errors: string[] = []
  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`Use at least ${PASSWORD_MIN_LENGTH} characters (12 or more is recommended)`)
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    errors.push(`Use at most ${PASSWORD_MAX_LENGTH} characters`)
  }
  return errors
}

async function deriveBits(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encodeUtf8(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    key,
    KEY_BITS,
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const hash = await deriveBits(password, salt, PBKDF2_ITERATIONS)
  return `${PREFIX}$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(hash)}`
}

interface ParsedHash {
  iterations: number
  salt: Uint8Array
  hash: Uint8Array
}

function parseHash(stored: string): ParsedHash | null {
  const parts = stored.split('$')
  if (parts.length !== 4 || parts[0] !== PREFIX) return null
  const iterations = Number(parts[1])
  if (!Number.isInteger(iterations) || iterations < 100_000) return null
  const salt = base64ToBytes(parts[2] ?? '')
  const hash = base64ToBytes(parts[3] ?? '')
  if (!salt || !hash || salt.length === 0 || hash.length === 0) return null
  return { iterations, salt, hash }
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored)
  if (!parsed) return false
  const candidate = await deriveBits(password, parsed.salt, parsed.iterations)
  return timingSafeEqualBytes(candidate, parsed.hash)
}
