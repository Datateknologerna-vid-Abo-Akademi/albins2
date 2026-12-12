import MiniSearch from 'minisearch'
import type { Songbook } from '@/shared/schemas'
import { plainLyrics } from './lyrics'

export type Song = Songbook['categories'][number]['songs'][number]

export function makeLibrary(book: Songbook) {
  const collator = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' })
  const byPageThenOrder = (a: Song, b: Song) =>
    order(a.page_number, b.page_number) || order(a.order, b.order) || collator.compare(a.title, b.title)
  const categories = [...book.categories]
    .sort((a, b) => order(a.order, b.order) || a.id - b.id)
    .map((category) => ({ ...category, songs: [...category.songs].sort(byPageThenOrder) }))
  const songs = categories.flatMap(({ songs }) => songs)

  const byId = new Map<number, Song>()
  const positions = new Map<number, number>()
  const pages = new Map<number, Song[]>()
  for (const [position, song] of songs.entries()) {
    byId.set(song.id, song)
    positions.set(song.id, position)
    for (const page of new Set([song.page_number, song.negative_page_number])) {
      if (page === null) continue
      const matches = pages.get(page)
      if (matches) matches.push(song)
      else pages.set(page, [song])
    }
  }
  const searchOrder = [...songs].sort(compareSearchOrder)
  return { categories, songs, byId, positions, pages, searchOrder }
}

function order(a: number | null, b: number | null) {
  return (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER)
}

export type Library = ReturnType<typeof makeLibrary>
export type Match = { song: Song; snippet?: string }

type SearchDocument = {
  id: number
  title: string
  melody: string
  author: string
  category: string
  lyrics: string
}

const indexed = new WeakMap<Library, ReturnType<typeof createSearch>>()
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const tokens = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
const searchWeight = { title: 8, author: 2, melody: 2, category: 1, lyrics: 1 }
const alphabet = new Intl.Collator('sv')

function compareSearchOrder(a: Song, b: Song) {
  return order(a.page_number, b.page_number) || alphabet.compare(a.title, b.title)
}

function literalRank(doc: SearchDocument, query: string): number {
  if (doc.title === query) return 1
  if (doc.title.includes(query)) return 2
  if (doc.author === query) return 3
  if (doc.author.includes(query)) return 4
  if (doc.lyrics.includes(query)) return 5
  if (doc.melody === query || doc.category === query) return 6
  if (doc.melody.includes(query) || doc.category.includes(query)) return 7
  return Infinity
}

function createSearch(library: Library) {
  const index = new MiniSearch<SearchDocument>({
    fields: ['title', 'melody', 'author', 'category', 'lyrics'],
    tokenize: tokens,
    processTerm: normalize,
  })
  const lines = new Map<number, string[]>()
  const documents = library.searchOrder.map((song): SearchDocument => {
    const lyrics = plainLyrics(song.content ?? '')
    lines.set(song.id, [lyrics])
    return {
      id: song.id,
      title: normalize(song.title),
      melody: normalize(song.melody ?? ''),
      author: normalize(song.author ?? ''),
      category: normalize(song.category_name),
      lyrics: normalize(lyrics),
    }
  })
  index.addAll(documents)
  return { index, lines, documents }
}

export function warmSearch(library: Library) {
  const existing = indexed.get(library)
  if (existing) return existing
  const search = createSearch(library)
  indexed.set(library, search)
  return search
}

export function searchSongs(library: Library, input: string): Match[] {
  const query = input.trim().slice(0, 160).trim()
  if (!query) return library.searchOrder.map((song) => ({ song }))
  const { index, lines, documents } = warmSearch(library)
  const plainQuery = normalize(query).replace(/\s+/gu, ' ')
  const terms = tokens(plainQuery)
  if (!plainQuery) return []

  const found = new Map<number, Match>()
  if (/^[+-]?\d+$/u.test(query)) {
    for (const song of library.pages.get(Number(query)) ?? []) found.set(song.id, { song })
  }
  // Preserve v2 substring and phrase hits, including parts of compound words.
  const literal = documents.map((doc) => ({ id: doc.id, rank: literalRank(doc, plainQuery) }))
    .filter(({ rank }) => Number.isFinite(rank)).sort((a, b) => a.rank - b.rank)
  for (const { id, rank } of literal) {
    const song = library.byId.get(id)
    if (song && !found.has(id)) found.set(id, { song, snippet: rank === 5 ? snippet(lines.get(id) ?? [], [plainQuery]) : undefined })
  }

  const strict = index.search(plainQuery, { boost: searchWeight, prefix: true, combineWith: 'AND' })
  const fuzzy = index.search(plainQuery, { fields: ['title'], prefix: true, fuzzy: (term) => term.length >= 4 ? 0.25 : false, combineWith: 'AND' })
  for (const result of [...strict, ...fuzzy]) {
    const song = library.byId.get(result.id)
    if (!song || found.has(song.id)) continue
    const fields = Object.values(result.match).flat()
    const excerpt = fields.includes('lyrics')
      ? snippet(lines.get(song.id) ?? [], terms)
      : undefined
    found.set(song.id, { song, snippet: excerpt })
  }
  return [...found.values()]
}

function snippet(lines: string[], terms: string[]) {
  for (const line of lines) {
    const normalized = normalize(line)
    const at = terms.reduce((earliest, term) => {
      const position = normalized.indexOf(term)
      return position >= 0 ? Math.min(position, earliest) : earliest
    }, Infinity)
    if (!Number.isFinite(at)) continue
    const start = Math.max(0, at - 32)
    const end = Math.min(line.length, start + 125)
    return `${start ? '…' : ''}${line.slice(start, end).trim()}${end < line.length ? '…' : ''}`
  }
}
