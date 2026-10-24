import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Compares the running public API's /api/songbook body with the read-only
 * reference export. The reference is the exact byte-for-byte response the old
 * stack served, so a match proves the data move and the new read path agree.
 *
 * Usage:
 *   pnpm run check:parity
 *   API_URL=http://127.0.0.1:8787/api/songbook pnpm run check:parity
 *
 * A TOKEN can be supplied explicitly. Otherwise the script mints one from
 * SESSION_SIGNING_SECRET (environment or v2/apps/api/.dev.vars).
 */

const here = dirname(fileURLToPath(import.meta.url))
const referencePath =
  process.env.SONGBOOK_REFERENCE ?? resolve(here, '../../.migration/songbook-reference.json')
const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:8787/api/songbook'

function readDevVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name]
  try {
    const contents = readFileSync(resolve(here, '../apps/api/.dev.vars'), 'utf8')
    for (const line of contents.split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (match !== null && match[1] === name) return match[2]
    }
  } catch {
    return undefined
  }
  return undefined
}

function mintToken(secret: string): string {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ exp: now + 3600, iat: now })).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

const reference = readFileSync(referencePath)
const expected = createHash('md5').update(reference).digest('hex')

let token = process.env.TOKEN
if (token === undefined) {
  const secret = readDevVar('SESSION_SIGNING_SECRET')
  if (secret === undefined) {
    console.error('No TOKEN and no SESSION_SIGNING_SECRET (environment or v2/apps/api/.dev.vars).')
    process.exit(1)
  }
  token = mintToken(secret)
}

const response = await fetch(apiUrl, { headers: { Authorization: `Bearer ${token}` } })
const body = Buffer.from(await response.arrayBuffer())
const actual = createHash('md5').update(body).digest('hex')

console.log(`status ${response.status}`)
console.log(`reference ${reference.length} bytes md5 ${expected}`)
console.log(`response  ${body.length} bytes md5 ${actual}`)

if (response.status !== 200 || body.length !== reference.length || actual !== expected) {
  console.error('PARITY FAILED')
  process.exit(1)
}

console.log('PARITY OK')
