import { type ColumnDef } from '@tanstack/react-table'
import { ArrowUpRight, Folders, History, Music2, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { type CategoryInput, type SongInput } from '@/shared/schemas'
import { api } from '../api'
import { AuditPanel } from './audit'
import { CategoryEditor, SongEditor, type Category, type Song } from './editors'
import { LibraryTable, swedishSort } from './library-table'
import { Button, Input, Modal, Notice, Select, Tabs, TabsList, TabsTrigger } from './ui'
import './admin.css'

type Library = { songs: Song[]; categories: Category[] }
type Tab = 'songs' | 'categories' | 'log'
type Editor = { kind: 'song'; record: Song | null } | { kind: 'category'; record: Category | null }
type Deletion = { kind: 'song'; record: Song } | { kind: 'category'; record: Category }

const admin = api.admin.api
const normalize = (value: string) => value.toLocaleLowerCase('sv').trim()
const songCountLabel = (count: number) => `${count} ${count === 1 ? 'sång' : 'sånger'}`
const errorCopy: Record<string, string> = {
  'Move or delete its songs before deleting this category.': 'Flytta sångerna till en annan kategori eller ta bort dem innan du tar bort kategorin.',
  'The selected category no longer exists.': 'Kategorin finns inte längre. Gå tillbaka till listan och uppdatera biblioteket innan du försöker igen.',
  'Song not found.': 'Sången finns inte längre. Uppdatera biblioteket för att se den aktuella listan.',
  'Category not found.': 'Kategorin finns inte längre. Uppdatera biblioteket för att se den aktuella listan.',
  'Editor writes must come from this site.': 'Spara från den vanliga adressen till redigeraren och försök igen.',
}

type RpcResponse = Pick<Response, 'status' | 'type' | 'redirected' | 'headers' | 'ok'> & { json: () => Promise<unknown> }

async function checkResponse(response: RpcResponse, fallback: string) {
  if (response.status === 401 || response.type === 'opaqueredirect' || (response.redirected && !response.headers.get('Content-Type')?.includes('json'))) {
    throw new Error('Logga in via Cloudflare Access. Öppna redigeraren i en ny flik om du har osparade ändringar här.')
  }
  if (response.ok && response.headers.get('Content-Type')?.includes('json')) return
  const body: unknown = await response.json().catch(() => null)
  const detail = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : ''
  if (response.status === 403) throw new Error(errorCopy[detail] ?? 'Du har inte redigeringsbehörighet. Kontrollera vilket konto du använder i Cloudflare Access eller kontakta den som ansvarar för sångboken.')
  if (response.status === 413) throw new Error('Texten är för lång för att sparas. Korta ned sångtexten och försök igen.')
  throw new Error(errorCopy[detail] ?? (detail && response.status < 500 ? `${fallback} ${detail}` : fallback))
}

async function request<T extends RpcResponse>(run: () => Promise<T>, fallback: string) {
  let response: T
  try {
    response = await run()
  } catch {
    throw new Error(`${fallback} Kontrollera anslutningen. Om Access-sessionen har gått ut kan du öppna redigeraren i en ny flik och logga in igen.`)
  }
  await checkResponse(response, fallback)
  return response
}

async function write(run: () => Promise<RpcResponse>, fallback: string) {
  const response = await request(run, fallback)
  const result: unknown = await response.json().catch(() => null)
  if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true) throw new Error(fallback)
}

function pagesFor(song: Song) {
  return [song.pageNumber === null ? null : `Sida ${song.pageNumber}`, song.negativePageNumber === null ? null : `Bakifrån ${song.negativePageNumber}`].filter(Boolean).join(', ')
}

const focusWhenReady = (target: () => HTMLElement | null | undefined) => requestAnimationFrame(() => target()?.focus())
const secondary = { headerClass: 'hidden sm:table-cell', cellClass: 'hidden sm:table-cell' }
const action = { headerClass: 'w-14', cellClass: 'w-14 pe-2 ps-0 sm:pe-3' }

export function AdminPage() {
  const [library, setLibrary] = useState<Library | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState<Tab>('songs')
  const [keyboard, setKeyboard] = useState(false)
  const [songQuery, setSongQuery] = useState('')
  const [categoryQuery, setCategoryQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [deletion, setDeletion] = useState<Deletion | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const filterId = useId()
  const listHeading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const previous = document.title
    document.title = 'Redigera sångboken | Albin'
    return () => { document.title = previous }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await request(() => admin.library.$get(undefined, { init: { signal: controller.signal, redirect: 'manual' } }), 'Sångboken kunde inte hämtas.')
        const data = await response.json()
        if (!Array.isArray(data.categories) || !Array.isArray(data.songs)) throw new Error('Sångboken kunde inte hämtas. Svaret från servern gick inte att läsa.')
        if (!controller.signal.aborted) {
          setLibrary(data)
          setCategoryFilter((current) => data.categories.some(({ id }) => String(id) === current) ? current : '')
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Sångboken kunde inte hämtas.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [refresh])

  const categories = useMemo(() => [...(library?.categories ?? [])].sort((a, b) => swedishSort.compare(a.name, b.name)), [library])
  const categoriesById = useMemo(() => new Map(categories.map((category) => [category.id, category.name])), [categories])
  const songCounts = useMemo(() => {
    const counts = new Map<number, number>()
    for (const song of library?.songs ?? []) counts.set(song.categoryId, (counts.get(song.categoryId) ?? 0) + 1)
    return counts
  }, [library])
  const filteredSongs = useMemo(() => {
    const terms = normalize(songQuery).split(/\s+/).filter(Boolean)
    return (library?.songs ?? []).filter((song) => {
      if (categoryFilter && String(song.categoryId) !== categoryFilter) return false
      const text = normalize([song.title, song.author, song.melody, pagesFor(song)].join(' '))
      return terms.every((term) => text.includes(term))
    })
  }, [library, songQuery, categoryFilter])
  const filteredCategories = useMemo(() => categories.filter((category) => normalize(category.name).includes(normalize(categoryQuery))), [categories, categoryQuery])

  function reload() {
    setLoadError('')
    setLoading(true)
    setRefresh((value) => value + 1)
  }

  const openEditor = useCallback((next: Editor, trigger: HTMLElement) => {
    opener.current = trigger
    setMessage('')
    setEditor(next)
  }, [])

  function closeEditor() {
    setEditor(null)
    focusWhenReady(() => opener.current?.isConnected ? opener.current : listHeading.current)
  }

  function finish(success: string) {
    setEditor(null)
    setDeletion(null)
    setMessage(success)
    reload()
    focusWhenReady(() => listHeading.current)
  }

  const writeOptions = { init: { redirect: 'manual' as const } }
  async function saveSong(song: Song | null, json: SongInput) {
    await write(() => song ? admin.songs[':id'].$put({ param: { id: String(song.id) }, json }, writeOptions) : admin.songs.$post({ json }, writeOptions), 'Sången kunde inte sparas.')
    finish(song ? 'Sången sparades.' : 'Sången skapades.')
  }

  async function saveCategory(category: Category | null, json: CategoryInput) {
    await write(() => category ? admin.categories[':id'].$put({ param: { id: String(category.id) }, json }, writeOptions) : admin.categories.$post({ json }, writeOptions), 'Kategorin kunde inte sparas.')
    finish(category ? 'Kategorin sparades.' : 'Kategorin skapades.')
  }

  const openDeletion = useCallback((next: Deletion) => {
    setMessage('')
    setDeleteError('')
    setDeletion(next)
  }, [])

  function closeDeletion() {
    // The modal restores focus to the button that opened it.
    setDeletion(null)
  }

  async function confirmDeletion(target: Deletion) {
    const isSong = target.kind === 'song'
    setDeleteBusy(true)
    setDeleteError('')
    try {
      const param = { id: String(target.record.id) }
      await write(() => isSong ? admin.songs[':id'].$delete({ param }, writeOptions) : admin.categories[':id'].$delete({ param }, writeOptions), isSong ? 'Sången kunde inte tas bort.' : 'Kategorin kunde inte tas bort.')
      finish(isSong ? 'Sången togs bort.' : 'Kategorin togs bort.')
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Det gick inte att ta bort posten.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const showCategorySongs = useCallback((id: number) => {
    setDeletion(null)
    setSongQuery('')
    setCategoryFilter(String(id))
    setTab('songs')
    focusWhenReady(() => listHeading.current)
  }, [])

  function resetSongFilters() {
    setSongQuery('')
    setCategoryFilter('')
  }

  const categoryName = useCallback((id: number) => categoriesById.get(id) ?? 'Okänd kategori', [categoriesById])
  const songColumns = useMemo<ColumnDef<Song>[]>(() => [
    {
      accessorKey: 'title', header: 'Titel', sortDescFirst: false,
      sortingFn: (a, b) => swedishSort.compare(a.original.title, b.original.title),
      meta: { rowHeader: true },
      cell: ({ row: { original: song } }) => (
        <div className="space-y-0.5">
          <Button variant="ghost" size="sm" className="admin-rowlink" onClick={(event) => openEditor({ kind: 'song', record: song }, event.currentTarget)} aria-label={`${song.title}, redigera sång`}>
            <span className="wrap-anywhere">{song.title}</span>
          </Button>
          {(song.author || song.melody) && <p className="wrap-anywhere admin-cell-meta">{[song.author, song.melody && `Melodi: ${song.melody}`].filter(Boolean).join(' / ')}</p>}
          <p className="wrap-anywhere admin-cell-meta sm:hidden">
            {[categoryName(song.categoryId), pagesFor(song)].filter(Boolean).join(' / ')}
          </p>
        </div>
      ),
    },
    { id: 'category', accessorFn: (song) => categoryName(song.categoryId), header: 'Kategori', sortDescFirst: false, sortingFn: (a, b) => swedishSort.compare(categoryName(a.original.categoryId), categoryName(b.original.categoryId)), meta: { ...secondary, cellClass: `${secondary.cellClass} wrap-anywhere` } },
    { id: 'pages', accessorFn: (song) => song.pageNumber ?? undefined, header: 'Sida', sortUndefined: 'last', sortDescFirst: false, meta: secondary, cell: ({ row }) => pagesFor(row.original) || 'Saknas' },
    { id: 'actions', header: () => <span className="sr-only">Åtgärder</span>, meta: action, cell: ({ row: { original } }) => <Button variant="ghost" className="admin-iconbutton" aria-label={`Ta bort ${original.title}`} onClick={() => openDeletion({ kind: 'song', record: original })}><Trash2 aria-hidden="true" /></Button> },
  ], [categoryName, openDeletion, openEditor])
  const categoryColumns = useMemo<ColumnDef<Category>[]>(() => [
    {
      accessorKey: 'name', header: 'Namn', sortDescFirst: false,
      sortingFn: (a, b) => swedishSort.compare(a.original.name, b.original.name), meta: { rowHeader: true },
      cell: ({ row: { original: category } }) => <Button variant="ghost" size="sm" className="admin-rowlink" onClick={(event) => openEditor({ kind: 'category', record: category }, event.currentTarget)} aria-label={`${category.name}, redigera kategori`}><span className="wrap-anywhere">{category.name}</span></Button>,
    },
    { id: 'songs', accessorFn: (category) => songCounts.get(category.id) ?? 0, header: 'Sånger', sortDescFirst: false, cell: ({ row: { original: category } }) => {
      const count = songCounts.get(category.id) ?? 0
      return count ? <Button variant="ghost" size="sm" aria-label={`${songCountLabel(count)} i ${category.name}`} onClick={() => showCategorySongs(category.id)}>{count}</Button> : '0'
    } },
    { id: 'order', accessorFn: (category) => category.order ?? undefined, header: 'Sorteringsnummer', sortUndefined: 'last', sortDescFirst: false, meta: secondary, cell: ({ row }) => row.original.order ?? 'Saknas' },
    { id: 'actions', header: () => <span className="sr-only">Åtgärder</span>, meta: action, cell: ({ row: { original } }) => <Button variant="ghost" className="admin-iconbutton" aria-label={`Ta bort ${original.name}`} onClick={() => openDeletion({ kind: 'category', record: original })}><Trash2 aria-hidden="true" /></Button> },
  ], [openDeletion, openEditor, showCategorySongs, songCounts])

  const blockedCount = deletion?.kind === 'category' ? songCounts.get(deletion.record.id) ?? 0 : 0
  const blocked = blockedCount > 0

  const counts = { songs: library?.songs.length ?? 0, categories: categories.length }
  const section = tab === 'songs'
    ? { title: 'Sånger', description: `Hantera sånger, texter och placering. ${counts.songs === 1 ? '1 sång' : `${counts.songs} sånger`} i sångboken.` }
    : tab === 'categories'
      ? { title: 'Kategorier', description: 'Dela in sångboken i kategorier. En kategori som används kan inte tas bort förrän sångerna har flyttats.' }
      : { title: 'Logg', description: 'Varje sparad ändring med vem som gjorde den och när. Loggen kan inte redigeras i redigeraren.' }

  return (
    <main className="albins-admin" lang="sv">
      <Tabs.Root orientation="vertical" value={tab}
        onValueChange={(value) => setTab(value === 'categories' || value === 'log' ? value : 'songs')}
        onKeyDownCapture={() => setKeyboard(true)}
        onPointerDownCapture={() => setKeyboard(false)}
        data-keyboard={keyboard ? 'true' : undefined}
        className="admin-shell">
        <aside className="admin-sidebar">
          <a className="admin-brand" href="/" aria-label="Albins sångbok, öppna sångboken">
            <span className="admin-brand-mark" aria-hidden="true">A</span>
            <span className="admin-brand-text">
              <span className="admin-brand-name">Albins</span>
              <span className="admin-brand-sub">Sångbok</span>
            </span>
          </a>
          <div>
            <p className="admin-nav-label" aria-hidden="true">Innehåll</p>
            <TabsList aria-label="Innehåll i sångboken">
              <TabsTrigger value="songs" aria-label="Sånger"><Music2 aria-hidden="true" />Sånger<span className="admin-nav-count" aria-hidden="true">{counts.songs}</span></TabsTrigger>
              <TabsTrigger value="categories" aria-label="Kategorier"><Folders aria-hidden="true" />Kategorier<span className="admin-nav-count" aria-hidden="true">{counts.categories}</span></TabsTrigger>
              <TabsTrigger value="log" aria-label="Logg"><History aria-hidden="true" />Logg</TabsTrigger>
            </TabsList>
          </div>
          <div className="admin-sidebar-foot">
            <a className="admin-sidebar-link" href="/">Öppna sångboken <ArrowUpRight aria-hidden="true" className="ms-auto size-4" /></a>
          </div>
        </aside>
        <div className="admin-main">
          <header className="admin-topbar">
            <nav className="admin-crumbs" aria-label="Brödsmulor">
              <a href="/">Albins sångbok</a>
              <span className="admin-crumbs-sep" aria-hidden="true">/</span>
              <span className="admin-crumbs-current" aria-current="page">{section.title}</span>
            </nav>
            <div className="admin-topbar-actions">
              <Button variant="outline" size="sm" onClick={reload}><RefreshCw aria-hidden="true" /> Uppdatera</Button>
            </div>
          </header>
          <div className="admin-content">
            {message && <div className="admin-alerts"><Notice>{message}</Notice></div>}
            <div hidden={editor !== null}>
              <div className="admin-pagehead">
                <div>
                  <h1 ref={listHeading} tabIndex={-1} className="admin-title">{section.title}</h1>
                  <p className="admin-subtitle">{section.description}</p>
                </div>
                {tab === 'songs' && <Button size="lg" disabled={!categories.length} onClick={(event) => openEditor({ kind: 'song', record: null }, event.currentTarget)}><Plus aria-hidden="true" /> Ny sång</Button>}
                {tab === 'categories' && <Button size="lg" onClick={(event) => openEditor({ kind: 'category', record: null }, event.currentTarget)}><Plus aria-hidden="true" /> Ny kategori</Button>}
              </div>
              {loadError ? <div className="space-y-3"><Notice error>{loadError}</Notice><Button variant="outline" onClick={reload}>Försök igen</Button></div> : loading ? (
                <p className="admin-form-note" role="status">Hämtar sångboken…</p>
              ) : library && <>
                <Tabs.Content value="songs">
                  {categories.length === 0 && <div className="admin-alerts"><Notice>Skapa en kategori innan du kan lägga till sånger. <Button variant="ghost" size="sm" className="px-1 underline underline-offset-2" onClick={() => setTab('categories')}>Hantera kategorier</Button></Notice></div>}
                  <div className="admin-panel">
                    <div className="admin-toolbar">
                      <search className="admin-toolbar-search" aria-label="Filtrera sånger">
                        <label className="admin-field">
                          <span className="admin-label">Sök sånger</span>
                          <span className="relative">
                            <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
                            <Input name="song-query" type="search" className="ps-8" placeholder="Titel, melodi eller sidnummer" value={songQuery} onChange={(event) => setSongQuery(event.target.value)} />
                          </span>
                        </label>
                      </search>
                      <div className="admin-toolbar-field">
                        <label htmlFor={`${filterId}-category`} className="admin-label">Kategori</label>
                        <Select id={`${filterId}-category`} name="category-filter" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                          <option value="">Alla kategorier</option>
                          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </Select>
                      </div>
                      {(songQuery || categoryFilter) && <Button variant="ghost" size="sm" className="mb-0.5" onClick={resetSongFilters}>Rensa filter</Button>}
                    </div>
                    <LibraryTable data={filteredSongs} columns={songColumns} label="Sånger" defaultSort={[{ id: 'title', desc: false }]} emptyMessage={library.songs.length ? 'Inga sånger matchar filtren.' : 'Det finns inga sånger än.'} />
                  </div>
                </Tabs.Content>
                <Tabs.Content value="categories">
                  <div className="admin-panel">
                    <div className="admin-toolbar">
                      <search className="admin-toolbar-search" aria-label="Filtrera kategorier">
                        <label className="admin-field">
                          <span className="admin-label">Sök kategorier</span>
                          <span className="relative">
                            <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
                            <Input name="category-query" type="search" className="ps-8" placeholder="Kategorins namn" value={categoryQuery} onChange={(event) => setCategoryQuery(event.target.value)} />
                          </span>
                        </label>
                      </search>
                    </div>
                    <LibraryTable data={filteredCategories} columns={categoryColumns} label="Kategorier" defaultSort={[{ id: 'name', desc: false }]} emptyMessage={categories.length ? 'Inga kategorier matchar sökningen.' : 'Det finns inga kategorier än.'} />
                  </div>
                </Tabs.Content>
                <Tabs.Content value="log">
                  <AuditPanel refreshKey={refresh} />
                </Tabs.Content>
              </>}
            </div>
            {editor?.kind === 'song' && <SongEditor song={editor.record} categories={categories} categoryId={categoryFilter ? Number(categoryFilter) : categories.length === 1 ? categories[0].id : null} onCancel={closeEditor} onSave={(json) => saveSong(editor.record, json)} />}
            {editor?.kind === 'category' && <CategoryEditor category={editor.record} songCount={editor.record ? songCounts.get(editor.record.id) ?? 0 : 0} onCancel={closeEditor} onSave={(json) => saveCategory(editor.record, json)} />}
            {deletion && <Modal busy={deleteBusy} onClose={closeDeletion} title={blocked ? 'Kategorin används' : `Ta bort ${deletion.kind === 'song' ? deletion.record.title : deletion.record.name}?`}
              actions={<>
                <Button autoFocus variant="outline" disabled={deleteBusy} onClick={closeDeletion}>{blocked ? 'Stäng' : 'Avbryt'}</Button>
                {blocked ? <Button onClick={() => showCategorySongs(deletion.record.id)}>Visa sånger</Button> : <Button variant="danger" disabled={deleteBusy} aria-busy={deleteBusy || undefined} onClick={() => void confirmDeletion(deletion)}>{deleteBusy ? 'Tar bort…' : 'Ta bort'}</Button>}
              </>}>
              <p className="wrap-anywhere leading-relaxed">
                {blocked ? `I kategorin finns ${songCountLabel(blockedCount)}. Flytta sångerna till en annan kategori eller ta bort dem först.` : deletion.kind === 'song' ? 'Sången tas bort permanent.' : 'Kategorin tas bort permanent.'}
              </p>
              {deleteError && <div className="mt-3"><Notice error>{deleteError}</Notice></div>}
            </Modal>}
          </div>
        </div>
      </Tabs.Root>
    </main>
  )
}
