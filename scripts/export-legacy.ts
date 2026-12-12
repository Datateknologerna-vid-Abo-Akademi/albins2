import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { songbookSchema } from '../src/shared/schemas'
import { buildImportSql } from './import-sql'

/**
 * Reads the production Payload D1 database through Wrangler and writes the
 * songbook JSON plus the seed SQL for the new schema.
 *
 * The public read path of the old app already serves `content_html`, which is
 * the rendered lyrics, so this copies data rather than converting Lexical.
 * Only the three content tables are read; Payload users and passwords never
 * leave production.
 *
 * Usage:
 *   CLOUDFLARE_ACCOUNT_ID=... pnpm export:legacy [--database albins]
 *     [--json .migration/prod-songbook.json] [--sql .migration/prod-songbook.sql]
 */
const args = process.argv.slice(2)
const option = (name: string, fallback: string) => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}
const database = option('database', 'albins')
const jsonPath = option('json', '.migration/prod-songbook.json')
const sqlPath = option('sql', '.migration/prod-songbook.sql')

function query<T>(command: string): T[] {
  const output = execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', database, '--remote', '-y', '--json', '--command', command], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  })
  const parsed = JSON.parse(output) as { results?: T[] }[]
  const rows = parsed.flatMap((entry) => entry.results ?? [])
  return rows
}

type BookRow = { id: number, name: string }
type CategoryRow = { id: number, name: string, order: number | null, songbook_id: number }
type SongRow = {
  id: number, title: string, melody: string | null, author: string | null, content: string | null,
  page_number: number | null, negative_page_number: number | null, order: number | null, category_id: number,
}

const books = query<BookRow>('select id, name from songbooks order by id')
if (books.length !== 1) throw new Error(`Expected exactly one songbook, found ${books.length}`)
const categories = query<CategoryRow>('select id, name, "order", songbook_id from categories order by "order", id')
const songs = query<SongRow>('select id, title, melody, author, content_html as content, page_number, negative_page_number, "order", category_id from songs order by "order", id')
if (categories.length === 0) throw new Error('No categories found')
if (songs.length === 0) throw new Error('No songs found')

const book = books[0]
const categoryNames = new Map(categories.map((category) => [category.id, category.name]))
const songbook = songbookSchema.parse({
  id: book.id,
  name: book.name,
  categories: categories.map((category) => ({
    id: category.id,
    name: category.name,
    order: category.order,
    songs: songs.filter((song) => song.category_id === category.id).map((song) => ({
      id: song.id,
      title: song.title,
      audio: null,
      author: song.author,
      category: song.category_id,
      category_name: categoryNames.get(song.category_id) ?? '',
      content: song.content,
      melody: song.melody,
      negative_page_number: song.negative_page_number,
      order: song.order,
      page_number: song.page_number,
    })),
  })),
})

mkdirSync(dirname(jsonPath), { recursive: true })
writeFileSync(jsonPath, JSON.stringify(songbook, null, 2) + '\n', { mode: 0o600 })
const { sql, categories: categoryCount, songs: songCount } = buildImportSql(songbook)
mkdirSync(dirname(sqlPath), { recursive: true })
writeFileSync(sqlPath, sql, { mode: 0o600 })

// A count mismatch means a song pointed at a category outside the songbook.
const orphans = songs.filter((song) => !categoryNames.has(song.category_id))
if (orphans.length) throw new Error(`${orphans.length} songs reference a missing category: ${orphans.map((song) => song.id).join(', ')}`)

console.log(`Exported ${categoryCount} categories and ${songCount} songs. No production data was changed.`)
console.log(`JSON: ${jsonPath}`)
console.log(`SQL:  ${sqlPath}`)
