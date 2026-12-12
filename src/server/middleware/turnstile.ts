import { z } from 'zod'

const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const resultSchema = z.object({ success: z.literal(true), action: z.literal('session'), hostname: z.string() })

export async function verifyTurnstile(token: string, secret: string, hostnames: string, ip?: string) {
  const allowed = new Set(hostnames.split(',').map((hostname) => hostname.trim()).filter(Boolean))
  if (!allowed.size || !token || token.length > 2048) return false
  const body = new URLSearchParams({ response: token, secret })
  if (ip) body.set('remoteip', ip)
  try {
    const response = await fetch(siteverify, { method: 'POST', body, signal: AbortSignal.timeout(10_000) })
    if (!response.ok) return false
    const result = resultSchema.safeParse(await response.json())
    return result.success && allowed.has(result.data.hostname)
  } catch {
    return false
  }
}
