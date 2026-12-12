import { createRemoteJWKSet, jwtVerify } from 'jose'

const teamDomainPattern = /^https:\/\/[a-z\d][a-z\d-]*\.cloudflareaccess\.com$/i
const teamKeys = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

export type EditorIdentity = { email: string, subject: string }

/**
 * Validates the Access assertion and returns who is editing. The identity is
 * taken from the verified claims only, never from a request body or header that
 * a client could set on its own.
 */
export async function verifyEditor(token: string, issuer: string, audience: string): Promise<EditorIdentity | null> {
  if (!teamDomainPattern.test(issuer) || !audience || token.length > 12_288) return null
  let keys = teamKeys.get(issuer)
  if (!keys) {
    keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), { timeoutDuration: 5_000 })
    teamKeys.set(issuer, keys)
  }
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'iss', 'aud'],
    })
    const subject = typeof payload.sub === 'string' ? payload.sub : ''
    const email = typeof payload.email === 'string'
      ? payload.email
      : typeof payload.common_name === 'string' ? payload.common_name : subject
    return { email, subject }
  } catch {
    return null
  }
}
