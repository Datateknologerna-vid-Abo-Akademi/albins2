import { Link, Outlet, createRoute, useLocation, useNavigate } from '@tanstack/react-router'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { rootRoute } from '../root-route'
import { makeLibrary, searchSongs, warmSearch, type Library, type Match, type Song } from './library'
import { Lyrics } from './lyrics'
import { Reader } from './reader'
import { takeEnterRequest, useSongbook } from './songbook'
import { Verification } from './turnstile'
import './public.css'

const publicRoute = createRoute({ getParentRoute: () => rootRoute, id: 'public', component: PublicLayout })
const homeRoute = createRoute({ getParentRoute: () => publicRoute, path: '/', component: Home })
const categoriesRoute = createRoute({ getParentRoute: () => publicRoute, path: '/categories', component: Categories })
const songsRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: '/songs',
  validateSearch: (search: Record<string, unknown>): { category?: string } => ({ category: searchString(search.category) }),
  component: Songs,
})
const searchRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: '/search',
  validateSearch: (search: Record<string, unknown>): { q?: string; page?: number } => ({
    q: searchString(search.q)?.slice(0, 160),
    page: typeof search.page === 'number' && Number.isSafeInteger(search.page) && search.page > 1 ? search.page : undefined,
  }),
  component: Search,
})
const songRoute = createRoute({ getParentRoute: () => publicRoute, path: '/song/$id', component: SongPage })

export const publicRoutes = [publicRoute.addChildren([homeRoute, categoriesRoute, songsRoute, searchRoute, songRoute])] as const

function searchString(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined
}

type BookState = ReturnType<typeof useSongbook>
const PublicContext = createContext<{ book: BookState, library: Library | null } | null>(null)

function usePublic() {
  const value = useContext(PublicContext)
  if (!value) throw new Error('Public layout is missing')
  return value
}

function PublicLayout() {
  const book = useSongbook()
  const songbook = book.edition?.songbook
  const library = useMemo(() => songbook ? makeLibrary(songbook) : null, [songbook])
  const path = useLocation({ select: (location) => location.pathname })
  const navigate = useNavigate()
  const atHome = path === '/'
  const main = useRef<HTMLElement>(null)
  const lastView = useRef({ path, ready: Boolean(library) })

  // The songbook is read like a page, not a document list: keep the scroll
  // working but hide the desktop scrollbar while these routes are mounted.
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('public-scroll')
    return () => root.classList.remove('public-scroll')
  }, [])

  useEffect(() => {
    if (!library) return
    if (typeof window.requestIdleCallback === 'function') {
      const task = window.requestIdleCallback(() => warmSearch(library), { timeout: 1000 })
      return () => window.cancelIdleCallback(task)
    }
    const task = window.setTimeout(() => warmSearch(library), 32)
    return () => window.clearTimeout(task)
  }, [library])

  // Deep links only work once a songbook is on the device. Before that, every
  // route returns to the start screen instead of offering a download button in
  // the middle of a page the visitor cannot read yet. The opening stage is
  // exempt so a saved edition can load from IndexedDB first.
  const opening = book.stage === 'opening'
  useEffect(() => {
    if (atHome || library || opening) return
    void navigate({ to: '/', replace: true })
  }, [atHome, library, navigate, opening])

  useEffect(() => {
    if (lastView.current.path !== path || (!lastView.current.ready && library && !atHome)) {
      main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
    }
    lastView.current = { path, ready: Boolean(library) }
  }, [path, library, atHome])

  return (
    <PublicContext.Provider value={{ book, library }}>
      <div className="public-app">
        <a className="public-skip" href="#albins-main" onClick={(event) => {
          event.preventDefault()
          main.current?.focus()
          main.current?.scrollIntoView()
        }}>Skip to content</a>
        <main className={`public-main${atHome ? ' public-main--home' : ''}${path.startsWith('/song/') ? ' public-main--reader' : ''}`} id="albins-main" tabIndex={-1} ref={main}>
          {atHome || library ? <Outlet /> : null}
          {library && <SyncPanel book={book} />}
        </main>
        {!atHome && <footer className="public-footer">
          <nav aria-label="Sångboken" className="public-nav">
            <Link to="/categories" activeProps={{ 'aria-current': 'page' }}>Categories</Link>
            <Link to="/search" activeProps={{ 'aria-current': 'page' }}>Search</Link>
          </nav>
        </footer>}
      </div>
    </PublicContext.Provider>
  )
}

function SyncPanel({ book, home = false }: { book: BookState; home?: boolean }) {
  const { edition, saved, stage, online, siteKey, message, download, challengeFailed } = book
  const ready = Boolean(edition)
  const canAct = online && (stage === 'idle' || stage === 'error')
  const pending = stage === 'opening' || stage === 'downloading' || stage === 'challenge'
  const retryFocus = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const warmToken = useRef<{ token: string, at: number } | null>(null)

  useEffect(() => {
    if (stage === 'error' && document.activeElement === document.body) retryFocus.current?.focus()
  }, [stage])

  if (ready && saved && !pending && !message) {
    // Everything is current: no chrome, like the production start screen.
    if (online) return null
    return <p className="public-edition-status"><Icon name="check" />Offline · Showing the saved songbook</p>
  }
  // Fetching happens in the background, so the button never says "download".
  const action = stage === 'downloading' ? 'Opening…'
    : stage === 'error' ? 'Try again'
      : 'Skål!'
  const status = stage === 'challenge' ? 'Verifying…' : message

  return (
    <section className="public-sync" aria-label="Songbook" ref={panel}>
      <button className="public-primary" type="button" aria-disabled={!canAct} ref={retryFocus}
        aria-busy={stage === 'downloading' || undefined}
        onClick={() => {
          if (!canAct) return
          const warm = warmToken.current
          warmToken.current = null
          const fresh = warm && Date.now() - warm.at < 240_000 ? warm.token : undefined
          void download(fresh, Boolean(fresh))
        }}>
        {action}
      </button>
      {home ? (status || stage === 'challenge' || (stage === 'idle' && !ready && siteKey)) && (
        // Absolutely placed so the extra verification chrome does not re-center
        // the start screen when it appears.
        <div className="public-sync-overlay">
          {status && <p className="public-muted" role={message ? 'status' : undefined}>{status}</p>}
          {stage === 'challenge' && <Verification siteKey={siteKey} onToken={download} onError={challengeFailed} />}
          {stage === 'idle' && !ready && (
            // Warm the challenge while the visitor is still on the start
            // screen, so pressing the button can spend a ready token.
            <Verification siteKey={siteKey} onToken={(token) => { warmToken.current = { token, at: Date.now() } }} onError={() => undefined} />
          )}
        </div>
      ) : <>
        {status && <p className="public-muted" role={message ? 'status' : undefined}>{status}</p>}
        {ready && !online && <p className="public-muted">Offline · Showing {saved ? 'the saved songbook' : 'the songbook from this tab'}</p>}
        {stage === 'challenge' && <Verification siteKey={siteKey} onToken={download} onError={challengeFailed} />}
      </>}
    </section>
  )
}

function PageHeading({ children, home = false }: { children: string; home?: boolean }) {
  useEffect(() => {
    document.title = home || children === 'Albins sångbok' ? 'Albins sångbok' : `${children} | Albins sångbok`
  }, [children, home])
  return <h1 className={`public-heading${home ? ' public-hidden' : ''}`} tabIndex={-1}>{children}</h1>
}

function Home() {
  const { book, library } = usePublic()
  const navigate = homeRoute.useNavigate()

  // Pressing the button opens the categories as soon as the list is there,
  // instead of leaving the visitor on the start screen for a second click.
  useEffect(() => {
    if (library && takeEnterRequest()) void navigate({ to: '/categories', replace: true })
  }, [library, navigate])

  return (
    <section className="public-home">
      <PageHeading home>Albins sångbok</PageHeading>
      <AlbinMark />
      {library ? <Link className="public-primary" to="/categories" aria-label="Skål! Open the categories">Skål!</Link> : <SyncPanel book={book} home />}
    </section>
  )
}

function AlbinMark() {
  const [pose, setPose] = useState<'rest' | 'spin' | 'fall'>('rest')
  const taps = useRef({ count: 0, last: 0, spins: 0 })
  const activate = (keyboard: boolean) => {
    if (pose !== 'rest' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const history = taps.current
    const now = performance.now()
    history.count = now - history.last < 600 ? history.count + 1 : 1
    history.last = now
    if (!keyboard && history.count < 3) return
    history.count = 0
    history.spins += 1
    setPose(history.spins < 10 ? 'spin' : 'fall')
  }
  return <div className="public-mark">
    {[0, 1, 2, 3, 4].map((index) => <img className="public-note" key={index} src="/note.svg" alt="" width="40" height="40" style={{ animationDelay: `${-index * 0.8}s` }} />)}
    <button className="public-mark-button" type="button" aria-label="Sätt Albin i rörelse" disabled={pose === 'fall'} onClick={(event) => activate(event.detail === 0)}>
      <img className={`public-mark-logo public-mark-logo--${pose}`} src="/Albin.svg" alt="" width="359" height="348"
        onAnimationEnd={() => { if (pose === 'spin') setPose('rest') }} />
    </button>
  </div>
}

function Categories() {
  const { library } = usePublic()
  if (!library) return null
  return (
    <>
      <PageHeading>Categories</PageHeading>
      {library.categories.length ? <ul className="public-categories" role="list">
        {library.categories.map((category) => <li key={category.id}>
          <Link to="/songs" search={{ category: category.name }}>
            <span>{category.name}</span>
          </Link>
        </li>)}
      </ul> : <p className="public-muted">The songbook has no categories yet.</p>}
    </>
  )
}

function Songs() {
  const { library, book } = usePublic()
  const { category } = songsRoute.useSearch()
  if (!library) return null
  const chosen = category === undefined ? undefined : library.categories.find((item) => item.name === category)
  const loading = book.partial && !chosen?.songs.length
  const empty = loading ? 'Loading songs…'
    : category === undefined ? 'No songs found in this category.'
      : chosen ? 'No songs found in this category.' : 'This category is not in this version of the songbook.'
  return (
    <>
      <PageHeading>{category ?? ''}</PageHeading>
      <SongList key={category ?? 'none'} matches={(chosen?.songs ?? []).map((song) => ({ song }))} empty={empty} />
    </>
  )
}

function Search() {
  const { library, book } = usePublic()
  const navigate = searchRoute.useNavigate()
  const { q = '', page = 1 } = searchRoute.useSearch()
  const query = q.trim()
  const matches = useMemo(() => library ? searchSongs(library, query) : [], [library, query])
  const shown = query ? (matches.length === 1 ? '1 song' : `${matches.length} songs`) : ''
  const [announcement, setAnnouncement] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setAnnouncement(shown), 250)
    return () => window.clearTimeout(timer)
  }, [shown])

  return (
    <>
      <PageHeading>Search Songs</PageHeading>
      <search>
        <form className="public-search" action="/search" method="get" onSubmit={(event) => event.preventDefault()}>
          <input id="albins-query" type="search" name="q" value={q} maxLength={160} aria-label="Search songs"
            placeholder="Search by title, lyrics, or author..." autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search"
            onChange={(event) => void navigate({ search: { q: event.target.value || undefined }, replace: true, resetScroll: false })} />
        </form>
      </search>
      <p className="public-hidden" role="status">{announcement}</p>
      {book.partial ? <p className="public-muted" role="status">Loading songs…</p> : <SongList matches={matches} layout="center" pagination={{
        page,
        onPage: (nextPage) => void navigate({ search: { q: q || undefined, page: nextPage > 1 ? nextPage : undefined }, resetScroll: false }),
      }} empty="No matching songs found." />}
    </>
  )
}

function SongList({ matches, empty = 'No songs found in this category.', layout = 'left', pagination }: {
  matches: Match[]; empty?: string; layout?: 'left' | 'center'; pagination?: { page: number; onPage: (page: number) => void }
}) {
  const [limit, setLimit] = useState(30)
  const pageSize = 20
  const total = Math.ceil(matches.length / pageSize)
  const current = Math.min(pagination?.page ?? 1, total)
  const shown = pagination ? matches.slice((current - 1) * pageSize, current * pageSize) : matches.slice(0, limit)
  if (!matches.length) return <p className="public-muted">{empty}</p>
  return (
    <>
      <ul className={`public-song-list public-song-list--${layout}`} role="list">
        {shown.map(({ song }) => <li key={song.id}>
          <Link to="/song/$id" params={{ id: String(song.id) }}>
            {layout === 'center' ? <>
              <strong className="public-card-title">{song.title}</strong>
              <span className="public-card-line">Mel: {song.melody || 'Unknown'}</span>
              <span className="public-card-line">{song.category_name || 'Unknown'}</span>
            </> : <>
              <strong className="public-card-title">{song.title}</strong>
              <span className="public-card-line">Melody: {song.melody || 'Unknown'}</span>
            </>}
            {song.page_number !== null && <span className="public-card-page" aria-label={`Page ${song.page_number}`}>{song.page_number}</span>}
            {song.negative_page_number !== null && <span className="public-card-page" aria-label={`Flipped page ${song.negative_page_number}`}>{song.negative_page_number}</span>}
          </Link>
        </li>)}
      </ul>
      {pagination && total > 1 && <Pagination current={current} total={total} onPage={pagination.onPage} />}
      {!pagination && matches.length > limit && <button className="public-secondary public-more" type="button" onClick={() => setLimit(limit + 30)}>Show more songs</button>}
    </>
  )
}

function Pagination({ current, total, onPage }: { current: number; total: number; onPage: (page: number) => void }) {
  const numbers = [...new Set([1, current - 1, current, current + 1, total])].filter((page) => page >= 1 && page <= total)
  return <nav className="public-pagination" aria-label="Result pages">
    <button type="button" className="public-secondary" disabled={current === 1} aria-label="Previous page" onClick={() => onPage(current - 1)}>←</button>
    {numbers.map((page, i) => <span className="public-page-option" key={page}>
      {i > 0 && page > numbers[i - 1] + 1 && <span aria-hidden="true">…</span>}
      <button type="button" className="public-secondary" aria-label={`Go to page ${page}`} aria-current={page === current ? 'page' : undefined} onClick={() => onPage(page)}>{page}</button>
    </span>)}
    <button type="button" className="public-secondary" disabled={current === total} aria-label="Next page" onClick={() => onPage(current + 1)}>→</button>
  </nav>
}

function SongPage() {
  const { id } = songRoute.useParams()
  const navigate = songRoute.useNavigate()
  const { library, book } = usePublic()
  const song = /^\d+$/.test(id) ? library?.byId.get(Number(id)) : undefined
  const position = song && library ? library.positions.get(song.id) : undefined
  const prev = position === undefined ? undefined : library?.songs[position - 1]
  const next = position === undefined ? undefined : library?.songs[position + 1]

  if (book.partial && !song) return <p className="public-muted" role="status">Loading song…</p>

  if (!song || !library) return <>
    <PageHeading>Song not found</PageHeading>
    <p className="public-muted">This song is not in this version of the songbook.</p>
    <Link className="public-primary" to="/search">Search the songbook</Link>
  </>

  return <Reader song={song} prev={prev} next={next}
    onNavigate={(nextId) => void navigate({ to: '/song/$id', params: { id: String(nextId) }, resetScroll: true })} />
}

type IconName = 'book' | 'search' | 'star' | 'left' | 'right' | 'check' | 'clock'
const shapes: Record<IconName, ReactNode> = {
  book: <><path d="M12 7c-2-2-5-3-9-3v14c4 0 7 1 9 3 2-2 5-3 9-3V4c-4 0-7 1-9 3Z" /><path d="M12 7v14" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" />,
  left: <path d="m15 6-6 6 6 6" />,
  right: <path d="m9 6 6 6-6 6" />,
  check: <path d="m5 12 4 4L19 6" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
}

function Icon({ name }: { name: IconName }) {
  return <svg className="public-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>
}
