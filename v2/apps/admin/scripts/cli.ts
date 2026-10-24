import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'

/**
 * Tiny CLI helpers shared by the setup and seed scripts. No dependencies, no
 * secret defaults: the caller supplies credentials interactively, through
 * environment variables, or through stdin.
 */

export interface ParsedArgs {
  values: Record<string, string>
  flags: Set<string>
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const values: Record<string, string> = {}
  const flags = new Set<string>()
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === undefined || !argument.startsWith('--')) continue
    const equals = argument.indexOf('=')
    if (equals !== -1) {
      values[argument.slice(2, equals)] = argument.slice(equals + 1)
      continue
    }
    const name = argument.slice(2)
    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      values[name] = next
      index += 1
    } else {
      flags.add(name)
    }
  }
  return { values, flags }
}

export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  return trimmed === '' ? 'http://127.0.0.1:8788' : trimmed
}

/** Reads `KEY=VALUE` pairs from `.dev.vars`; returns an empty map if absent. */
export async function readDevVars(): Promise<Record<string, string>> {
  const url = new URL('../.dev.vars', import.meta.url)
  let text: string
  try {
    text = await readFile(fileURLToPath(url.href), 'utf8')
  } catch {
    return {}
  }
  const values: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed)
    if (!match) continue
    const key = match[1]
    if (key === undefined) continue
    let value = (match[2] ?? '').trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

export async function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await rl.question(question)).trim()
  } finally {
    rl.close()
  }
}

/** Reads one line from stdin, for piping a password in with --password-stdin. */
export async function readFirstLine(): Promise<string> {
  const rl = createInterface({ input: process.stdin })
  try {
    const iterator = rl[Symbol.asyncIterator]()
    const result = await iterator.next()
    if (result.done) return ''
    return String(result.value ?? '').trim()
  } finally {
    rl.close()
  }
}

/** Prompts without echoing the typed value when stdin is a TTY. */
export async function promptHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) return readFirstLine()
  process.stdout.write(question)
  const stdin = process.stdin
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return await new Promise<string>((resolve) => {
    let value = ''
    const cleanup = (): void => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.off('data', onData)
    }
    const onData = (chunk: string): void => {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') {
          cleanup()
          process.stdout.write('\n')
          resolve(value)
          return
        }
        if (character === '\u0003') {
          cleanup()
          process.stdout.write('\n')
          process.exitCode = 130
          resolve('')
          return
        }
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1)
          continue
        }
        value += character
      }
    }
    stdin.on('data', onData)
  })
}

export interface ApiEnvelopeError {
  error?: {
    code?: string
    message?: string
    details?: unknown
  }
}

export async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text()
  try {
    const body = JSON.parse(text) as ApiEnvelopeError
    if (body.error?.message) {
      const details = body.error.details
      if (details !== undefined) return `${body.error.message}: ${JSON.stringify(details)}`
      return body.error.message
    }
  } catch {
    // fall through to the raw body
  }
  return text.slice(0, 300)
}
