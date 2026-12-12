import { asc, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import type { Songbook, SongbookSong, SongInput } from '../../shared/schemas'
import { categories, revisions, songbooks, songs } from '../db/schema'
import { cleanLyrics } from './html'

export const libraryDb = (binding: D1Database) => drizzle(binding)
type DB = ReturnType<typeof libraryDb>

const sortedCategories = (db: DB) => db.select().from(categories).orderBy(asc(categories.order), asc(categories.id))
const sortedSongs = (db: DB) => db.select().from(songs).orderBy(asc(songs.order), asc(songs.id))
const selectRevision = (db: DB) => db.select({ version: revisions.version }).from(revisions).where(eq(revisions.id, 1))

export async function readVersion(db: DB) {
  const [row] = await selectRevision(db)
  if (!row) throw new Error('D1 songbook revision is missing')
  return row.version
}

export async function readLibrary(db: DB) {
  const [categoryRows, songRows] = await db.batch([sortedCategories(db), sortedSongs(db)])
  return { categories: categoryRows, songs: songRows }
}

/** Categories and their names only. Small enough to render the app immediately. */
export async function readSummary(db: DB): Promise<{ version: string; songbook: Songbook }> {
  const [[revision], [book], categoryRows] = await db.batch([
    selectRevision(db),
    db.select().from(songbooks).where(eq(songbooks.id, 1)),
    sortedCategories(db),
  ])
  if (!revision || !book) throw new Error('D1 songbook is missing')
  return {
    version: revision.version,
    songbook: { ...book, categories: categoryRows.map((row) => ({ ...row, songs: [] })) },
  }
}

export async function readSnapshot(db: DB): Promise<{ version: string; songbook: Songbook }> {
  const [[revision], [book], categoryRows, songRows] = await db.batch([
    selectRevision(db),
    db.select().from(songbooks).where(eq(songbooks.id, 1)),
    sortedCategories(db),
    sortedSongs(db),
  ])
  if (!revision || !book) throw new Error('D1 songbook is missing')
  const groups = new Map<number, SongbookSong[]>()
  const names = new Map(categoryRows.map((category) => [category.id, category.name]))
  for (const song of songRows) {
    const group = groups.get(song.categoryId) ?? []
    group.push({
      id: song.id,
      title: song.title,
      audio: null,
      author: song.author,
      category: song.categoryId,
      category_name: names.get(song.categoryId) ?? '',
      content: song.content,
      melody: song.melody,
      negative_page_number: song.negativePageNumber,
      order: song.order,
      page_number: song.pageNumber,
    })
    groups.set(song.categoryId, group)
  }
  return {
    version: revision.version,
    songbook: { ...book, categories: categoryRows.map((row) => ({ ...row, songs: groups.get(row.id) ?? [] })) },
  }
}

export function sanitizeSong(song: SongInput): SongInput {
  return { ...song, content: song.content === null ? null : cleanLyrics(song.content) }
}

export function foreignKeyError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return /FOREIGN KEY constraint failed/i.test(error.message) || foreignKeyError(error.cause)
}
