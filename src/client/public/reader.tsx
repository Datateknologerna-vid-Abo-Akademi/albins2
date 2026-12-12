import { useCallback, useEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import type { Song } from './library'
import { Lyrics } from './lyrics'

const PEEK_PERCENT = 12
const PEEK_EDGE_PERCENT = 5
const PEEK_SCALE = 0.96
const SWIPE_ANIMATION_MS = 500

const idlePercent = 100 - PEEK_PERCENT
const parallax = PEEK_EDGE_PERCENT / idlePercent

/**
 * The reader from the production songbook: a stack of cards with the
 * neighbouring songs peeking out, a swipe that resists past the card width,
 * and a short shuffle animation before the next song loads. Keyboard arrows use
 * the same animation so both input methods behave identically.
 */
export function Reader({ song, prev, next, onNavigate }: {
  song: Song
  prev: Song | undefined
  next: Song | undefined
  onNavigate: (id: number) => void
}) {
  const stack = useRef<HTMLDivElement>(null)
  const [stackWidth, setStackWidth] = useState(360)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [advancing, setAdvancing] = useState<'prev' | 'next' | null>(null)
  const [locked, setLocked] = useState(true)
  const [startOffset, setStartOffset] = useState(0)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const delta = useRef(0)
  const verticalScroll = useRef(false)
  const timeout = useRef<number | null>(null)
  const unlockFrame = useRef<number | null>(null)

  const travel = Math.max(stackWidth * (idlePercent / 100), 160)
  const threshold = Math.min(120, travel * 0.3)

  useEffect(() => {
    const measure = () => { if (stack.current) setStackWidth(Math.max(stack.current.offsetWidth, 1)) }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useEffect(() => {
    setDragging(false)
    setAdvancing(null)
    setLocked(true)
    touchStart.current = null
    delta.current = 0
    verticalScroll.current = false
    setOffset(0)
    if (unlockFrame.current !== null) window.cancelAnimationFrame(unlockFrame.current)
    unlockFrame.current = window.requestAnimationFrame(() => {
      setLocked(false)
      unlockFrame.current = null
    })
  }, [song.id])

  useEffect(() => () => {
    if (timeout.current !== null) window.clearTimeout(timeout.current)
    if (unlockFrame.current !== null) window.cancelAnimationFrame(unlockFrame.current)
  }, [])

  const navigate = useCallback((direction: 'prev' | 'next'): boolean => {
    if (advancing) return false
    const target = direction === 'prev' ? prev : next
    if (!target) return false
    setStartOffset(offset)
    setAdvancing(direction)
    setDragging(false)
    touchStart.current = null
    timeout.current = window.setTimeout(() => onNavigate(target.id), SWIPE_ANIMATION_MS)
    return true
  }, [advancing, next, offset, onNavigate, prev])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], summary, button, a')) return
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
      if (window.getSelection()?.toString()) return
      if (navigate(event.key === 'ArrowLeft' ? 'prev' : 'next')) event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  const start = (event: TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1 || advancing) return
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
    delta.current = 0
    verticalScroll.current = false
    setDragging(true)
  }

  const move = (event: TouchEvent<HTMLElement>) => {
    const origin = touchStart.current
    if (!origin || advancing) return
    const raw = event.touches[0].clientX - origin.x
    const vertical = Math.abs(event.touches[0].clientY - origin.y)
    if (!verticalScroll.current && vertical > Math.abs(raw) && vertical > 8) {
      verticalScroll.current = true
      setDragging(false)
      touchStart.current = null
      setOffset(0)
      return
    }
    if (verticalScroll.current) return
    delta.current = raw
    const hasTarget = raw > 0 ? Boolean(prev) : Boolean(next)
    const resistance = 1 + Math.abs(raw) / (travel * 0.5)
    const resisted = hasTarget && Math.abs(raw) <= travel
      ? raw
      : Math.sign(raw) * (Math.abs(raw) / resistance)
    const limit = hasTarget ? travel * 1.1 : travel / 4
    setOffset(Math.sign(resisted) * Math.min(Math.abs(resisted), limit))
  }

  const end = () => {
    if (!touchStart.current || advancing) return
    if (verticalScroll.current) {
      verticalScroll.current = false
      touchStart.current = null
      setDragging(false)
      setOffset(0)
      return
    }
    const travelled = delta.current
    touchStart.current = null
    setDragging(false)
    if (travelled > threshold && navigate('prev')) return
    if (travelled < -threshold && navigate('next')) return
    setOffset(0)
    delta.current = 0
  }

  const offsetPercent = stackWidth ? (offset / stackWidth) * 100 : 0
  const progress = Math.min(Math.abs(offset) / travel, 1)
  const rightProgress = offset > 0 ? Math.min(offset / travel, 1) : 0
  const leftProgress = offset < 0 ? Math.min(-offset / travel, 1) : 0
  const transitions = dragging || locked
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const shuffle = advancing === 'prev' ? ' public-sheet--shuffle-right' : advancing === 'next' ? ' public-sheet--shuffle-left' : ''
  const activeStyle: CSSProperties & Record<string, string | number | undefined> = {
    transform: `translateX(${offsetPercent}%) scale(${1 - progress * 0.06}) rotate(${offsetPercent * 0.01}deg)`,
    transition: transitions ? 'none' : 'transform 450ms cubic-bezier(0.16, 1, 0.3, 1), opacity 450ms ease',
    opacity: 1 - progress * 0.2,
    zIndex: 2,
    '--public-swipe-progress': String(progress),
  }
  if (advancing && !reduced) {
    const startPercent = stackWidth ? (startOffset / stackWidth) * 100 : 0
    const startProgress = travel ? Math.min(Math.abs(startOffset) / travel, 1) : 0
    activeStyle['--public-start-offset'] = `${startPercent}%`
    activeStyle['--public-start-scale'] = String(1 - startProgress * 0.06)
    activeStyle['--public-start-rotate'] = `${startPercent * 0.01}deg`
    activeStyle.transition = 'none'
  }

  const peek = (direction: 'prev' | 'next', target: Song | undefined): CSSProperties | undefined => {
    if (!target) return undefined
    if (advancing === direction) {
      return { transform: 'translateX(0) scale(1)', opacity: 1, zIndex: 10, transition: reduced ? 'none' : 'transform 450ms cubic-bezier(0.16, 1, 0.3, 1), opacity 450ms ease' }
    }
    const edge = direction === 'prev' ? -PEEK_EDGE_PERCENT : PEEK_EDGE_PERCENT
    const pull = direction === 'prev' ? rightProgress : leftProgress
    return {
      transform: `translateX(${edge + offsetPercent * parallax}%) scale(${PEEK_SCALE + (1 - PEEK_SCALE) * pull})`,
      opacity: 0.15 + pull * 0.85,
      transition: transitions ? 'none' : 'transform 450ms cubic-bezier(0.16, 1, 0.3, 1), opacity 450ms ease',
      zIndex: pull > 0.01 ? 5 : 1,
    }
  }

  return (
    <div className="public-reader">
      <div className="public-stack" ref={stack}>
        {prev && <article className="public-sheet public-sheet--peek" style={peek('prev', prev)} aria-hidden="true">{body(prev, 'peek')}</article>}
        <article className={`public-sheet public-sheet--active${dragging ? ' public-sheet--dragging' : ''}${shuffle}`}
          style={activeStyle} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={end}>
          {body(song)}
        </article>
        {next && <article className="public-sheet public-sheet--peek" style={peek('next', next)} aria-hidden="true">{body(next, 'peek')}</article>}
      </div>
      {prev && <div className="public-hint public-hint--left" aria-live="polite" style={{ opacity: 0.3 + rightProgress * 0.7 }}>
        <p className="public-hint-label">Swipe right for previous</p>
        <p className="public-hint-title">{prev.title}{prev.page_number !== null && <span> · Page {prev.page_number}</span>}</p>
      </div>}
      {next && <div className="public-hint public-hint--right" aria-live="polite" style={{ opacity: 0.3 + leftProgress * 0.7 }}>
        <p className="public-hint-label">Swipe left for next</p>
        <p className="public-hint-title">{next.title}{next.page_number !== null && <span> · Page {next.page_number}</span>}</p>
      </div>}
    </div>
  )
}

function body(song: Song, variant: 'active' | 'peek' = 'active') {
  const Heading = variant === 'peek' ? 'h2' : 'h1'
  const both = song.page_number !== null && song.negative_page_number !== null
  return (
    <>
      <header className={`public-song-header${variant === 'peek' ? ' public-song-header--peek' : ''}`}>
        {both && <div className="public-page-number public-page-number--header" aria-hidden="true">{song.page_number}</div>}
        <Heading className="public-song-title" tabIndex={variant === 'active' ? -1 : undefined}>{song.title}</Heading>
        <div className="public-song-meta">
          {song.author && <p><strong>Author:</strong> {song.author}</p>}
          <p><strong>Mel:</strong> {song.melody || 'Unknown'}</p>
        </div>
      </header>
      {song.content ? <Lyrics content={song.content} /> : <p className="public-song-meta">No lyrics.</p>}
      {song.page_number !== null && song.negative_page_number === null && (
        <div className="public-page-number" aria-label="Songbook page number">{song.page_number}</div>
      )}
      {song.negative_page_number !== null && (
        <div className="public-page-number public-page-number--negative" aria-label="Flipped songbook page number">{song.negative_page_number}</div>
      )}
    </>
  )
}
