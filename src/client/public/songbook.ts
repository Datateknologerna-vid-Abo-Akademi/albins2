import Dexie, { type Table } from 'dexie'
import { useCallback, useEffect, useRef, useState } from 'react'
import { songbookSchema, type Songbook } from '@/shared/schemas'
import { api } from '../api'
import { openSongbook } from './sealed'
import { preloadVerification } from './turnstile'

type Edition = { version: string; songbook: Songbook }
type StoredEdition = Edition & { key: 'current' }
type Stage = 'opening' | 'idle' | 'downloading' | 'challenge' | 'error'

const database = new Dexie('albins-songbook') as Dexie & { editions: Table<StoredEdition, string> }
database.version(1).stores({ editions: 'key' })

function parseEdition(value: unknown): Edition | null {
  if (!value || typeof value !== 'object' || !('version' in value) || !('songbook' in value)) return null
  if (typeof value.version !== 'string' || !value.version) return null
  const result = songbookSchema.safeParse(value.songbook)
  return result.success ? { version: value.version, songbook: result.data } : null
}

let enterRequested = false
/** Set when the visitor pressed the button, so the app can open categories at once. */
export function requestEnter() { enterRequested = true }
export function takeEnterRequest() {
  const requested = enterRequested
  enterRequested = false
  return requested
}

const timeoutMs = 30_000
const revisionIntervalMs = 60_000

function timedRequest(controller: AbortController, timeout = timeoutMs) {
  const deadline = window.setTimeout(() => controller.abort('timeout'), timeout)
  const clear = () => window.clearTimeout(deadline)
  controller.signal.addEventListener('abort', clear, { once: true })
  return () => {
    controller.signal.removeEventListener('abort', clear)
    clear()
  }
}

export function useSongbook() {
  const [edition, setEdition] = useState<Edition | null>(null)
  const [saved, setSaved] = useState(false)
  const [stage, setStage] = useState<Stage>('opening')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [newEdition, setNewEdition] = useState(false)
  const [partial, setPartial] = useState(false)
  const [siteKey, setSiteKey] = useState('')
  const [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  const lastRevisionCheck = useRef(0)

  useEffect(() => {
    let active = true
    void database.editions.get('current').then((value) => {
      if (!active) return
      const local = parseEdition(value)
      if (local) {
        setEdition(local)
        setSaved(true)
        return
      }
      // Nothing stored yet: warm the challenge and its configuration so the
      // first press of the button does not wait for either.
      preloadVerification()
      void api.api.config.$get().then(async (response) => {
        if (!active || !response.ok) return
        const { siteKey } = await response.json()
        if (active && typeof siteKey === 'string') setSiteKey(siteKey)
      }).catch(() => undefined)
    }).catch(() => {
      // Storage can be blocked. A first visit can still read the book in this tab.
    }).finally(() => {
      if (active) setStage('idle')
    })

    return () => {
      active = false
      request.current?.abort()
      request.current = null
    }
  }, [])

  useEffect(() => {
    let revision: AbortController | undefined
    const checkRevision = async () => {
      if (!edition || !navigator.onLine || request.current || Date.now() - lastRevisionCheck.current < revisionIntervalMs) return
      lastRevisionCheck.current = Date.now()
      revision?.abort()
      const controller = new AbortController()
      const done = timedRequest(controller)
      const init = { signal: controller.signal, cache: 'no-store' as const, priority: 'low' as const }
      const active = () => !controller.signal.aborted && !request.current
      revision = controller
      try {
        const response = await api.api.songbook.version.$get(undefined, { init })
        if (!response.ok) return
        // The route returns a cached Response, so RPC cannot infer the body.
        const result = await response.json() as { version?: unknown }
        if (!active() || typeof result.version !== 'string') return
        if (result.version === edition.version) {
          setNewEdition(false)
          return
        }

        // A still-valid session can refresh silently. The summary carries the
        // key for the sealed payload, so it is fetched first.
        const summaryResponse = await api.api.songbook.summary.$get(undefined, { init })
        if (!active()) return
        if (!summaryResponse.ok) return
        const summaryBody = await summaryResponse.json() as { version?: unknown, key?: unknown }
        if (!active() || typeof summaryBody.version !== 'string' || typeof summaryBody.key !== 'string') return
        if (summaryBody.version === edition.version) return
        const snapshot = await api.api.songbook.$get(undefined, { init })
        if (!active() || !snapshot.ok) return
        const fresh = parseEdition(await openSongbook(summaryBody.key, await snapshot.arrayBuffer()))
        if (!active() || !fresh) return
        done()
        await database.editions.put({ ...fresh, key: 'current' })
        if (!active()) return
        setEdition(fresh)
        setSaved(true)
        setNewEdition(false)
      } catch {
        // Revision checks never make the downloaded edition unavailable.
      } finally {
        done()
      }
    }
    const onOnline = () => {
      setOnline(true)
      lastRevisionCheck.current = 0
      void checkRevision()
    }
    const onOffline = () => setOnline(false)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkRevision()
    }

    onVisible()
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      revision?.abort()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [edition])

  const download = useCallback(async (token?: string, allowRetry = false) => {
    if (request.current) return
    if (!navigator.onLine) {
      setMessage('Connect to the internet and try again.')
      setStage('error')
      return
    }
    const controller = new AbortController()
    request.current = controller
    const done = timedRequest(controller)
    const active = () => request.current === controller
    const init = { signal: controller.signal, cache: 'no-store' as const }
    setStage('downloading')
    setMessage('')
    try {
      // A warm token came from a challenge that ran before the press. If it
      // has gone stale, fall back to the normal challenge instead of failing.
      let proof = token
      if (proof) {
        const response = await api.api.session.$post({ json: { token: proof } }, { init })
        if (!response.ok) {
          if (!active()) return
          if (!allowRetry) {
            setMessage('Verification failed. Please try again.')
            setStage('error')
            return
          }
          proof = undefined
        }
      }

      // The category list is a few kilobytes, so the app opens as soon as it
      // arrives. Songs are fetched immediately after, while the visitor is
      // already using the categories.
      const response = await api.api.songbook.summary.$get(undefined, { init })
      if (response.status === 401 && !proof) {
        if (!siteKey) {
          const config = await api.api.config.$get(undefined, { init })
          if (!config.ok) throw new Error('Verification configuration unavailable')
          const body = await config.json()
          if (typeof body.siteKey !== 'string' || !body.siteKey) throw new Error('Missing verification key')
          if (!active()) return
          setSiteKey(body.siteKey)
        }
        setStage('challenge')
        return
      }
      if (!response.ok) throw new Error('Songbook unavailable')
      const summaryBody = await response.json() as { version?: unknown, key?: unknown, songbook?: unknown }
      if (typeof summaryBody.key !== 'string') throw new Error('Missing payload key')
      const summary = parseEdition({ version: summaryBody.version, songbook: summaryBody.songbook })
      if (!summary) throw new Error('Invalid songbook')
      if (!active()) return
      setEdition(summary)
      setPartial(true)
      setStage('idle')
      requestEnter()

      // Everything else loads behind the open app, then becomes the full edition.
      const full = await api.api.songbook.$get(undefined, { init })
      if (!full.ok) return
      const fresh = parseEdition(await openSongbook(summaryBody.key, await full.arrayBuffer()))
      if (!active() || !fresh) return
      done()
      lastRevisionCheck.current = Date.now()
      setEdition(fresh)
      setPartial(false)
      setSaved(true)
      setNewEdition(false)
      try {
        await database.editions.put({ ...fresh, key: 'current' })
      } catch {
        if (!active()) return
        setSaved(false)
        setMessage('The songbook could not be saved on this device. Check the browser storage settings and try again.')
        setStage('error')
      }
    } catch {
      if (!active()) return
      setMessage('The songbook could not be opened. Check the connection and try again.')
      setStage('error')
    } finally {
      done()
      if (active()) request.current = null
    }
  }, [saved, siteKey])

  const challengeFailed = useCallback(() => {
    setMessage('Verification could not be completed. Please try again.')
    setStage('error')
  }, [])

  return { edition, saved, stage, online, newEdition, partial, siteKey, message, download, challengeFailed }
}
