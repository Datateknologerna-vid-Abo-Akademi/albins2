import { useEffect, useRef } from 'react'

type TurnstileApi = {
  render: (target: HTMLElement, options: {
    sitekey: string
    action: 'session'
    appearance: 'interaction-only'
    size: 'flexible'
    theme: 'dark'
    callback: (token: string) => void
    'error-callback': () => void
    'expired-callback': () => void
    'timeout-callback': () => void
  }) => string
  remove: (widget: string) => void
}

const turnstileWindow = () => window as Window & { turnstile?: TurnstileApi }
let loading: Promise<TurnstileApi> | undefined

function loadTurnstile(): Promise<TurnstileApi> {
  const ready = turnstileWindow().turnstile
  if (ready) return Promise.resolve(ready)
  if (loading) return loading

  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    const finish = () => {
      window.clearTimeout(timeout)
      script.removeEventListener('load', onLoad)
      script.removeEventListener('error', onError)
    }
    function onError() {
      finish()
      script.remove()
      reject(new Error('Verification unavailable'))
    }
    function onLoad() {
      const turnstile = turnstileWindow().turnstile
      if (!turnstile) return onError()
      finish()
      resolve(turnstile)
    }
    const timeout = window.setTimeout(onError, 15_000)
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.addEventListener('load', onLoad)
    script.addEventListener('error', onError)
    document.head.appendChild(script)
  }).finally(() => { loading = undefined })
  return loading
}

/** Warms the challenge script so verification does not wait on a network fetch. */
export function preloadVerification() {
  void loadTurnstile().catch(() => undefined)
}

export function Verification({ siteKey, onToken, onError }: {
  siteKey: string
  onToken: (token: string) => void
  onError: () => void
}) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const target = container.current
    if (!target) return
    let widget: string | undefined
    let turnstile: TurnstileApi | undefined
    let active = true
    let finished = false
    const fail = () => {
      if (!active || finished) return
      finished = true
      onError()
    }

    void loadTurnstile().then((api) => {
      if (!active) return
      turnstile = api
      widget = api.render(target, {
        action: 'session',
        appearance: 'interaction-only',
        size: 'flexible',
        theme: 'dark',
        sitekey: siteKey,
        callback: (token) => {
          if (!active || finished) return
          finished = true
          onToken(token)
        },
        'error-callback': fail,
        'expired-callback': fail,
        'timeout-callback': fail,
      })
    }).catch(fail)

    return () => {
      active = false
      // A retry mounts a new widget so an already redeemed token cannot be sent again.
      if (widget !== undefined) turnstile?.remove(widget)
    }
  }, [siteKey, onToken, onError])

  return <div className="public-verification" ref={container} />
}
