import Unlock from './Unlock'

// Public, and already visible in the rendered HTML. Overridden at build time by
// VITE_TURNSTILE_SITE_KEY.
const DEFAULT_SITE_KEY = '0x4AAAAAAFXzEiqLnNlrl6Y1'

export default function HomePage() {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? DEFAULT_SITE_KEY

  return <Unlock siteKey={siteKey} />
}
