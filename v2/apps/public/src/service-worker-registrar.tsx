import { useEffect } from 'react'

/**
 * Registers the offline service worker.
 *
 * Registration is production-only. The `load` event has usually already fired
 * by the time a React effect runs, so register immediately in that case.
 */
export default function ServiceWorkerRegistrar(): null {
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
      return
    }

    const register = () => {
      navigator.serviceWorker.register('/service-worker.js').catch((error) => {
        console.error('Service worker registration failed', error)
      })
    }

    if (document.readyState === 'complete') {
      register()
      return
    }

    window.addEventListener('load', register)
    return () => window.removeEventListener('load', register)
  }, [])

  return null
}
