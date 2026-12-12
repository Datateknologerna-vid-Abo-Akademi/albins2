import type { EditorIdentity } from './middleware/access'

export type Bindings = Omit<CloudflareEnv, 'TURNSTILE_SITE_KEY' | 'TURNSTILE_HOSTNAMES' | 'ACCESS_TEAM_DOMAIN' | 'ACCESS_AUD'> & {
  TURNSTILE_SITE_KEY: string
  TURNSTILE_HOSTNAMES: string
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
  TURNSTILE_SECRET?: string
  SESSION_SIGNING_SECRET?: string
}

export type AppEnv = {
  Bindings: Bindings
  Variables: { editor: EditorIdentity }
}
