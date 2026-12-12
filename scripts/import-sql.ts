import { z } from 'zod'
import { cleanLyrics } from '../src/server/services/html'
import { songbookSchema } from '../src/shared/schemas'

/**
 * Builds the seed SQL for a freshly migrated database from a validated
 * songbook JSON export. Shared by the file based importer and by the legacy
 * export that reads the old D1 database directly.
 */
export function buildImportSql(book: z.infer<typeof songbookSchema>) {
  const quote = (value: string | number | null) => {
    if (value === null) return 'NULL'
    if (typeof value === 'number') return String(value)
    if (value.includes('\0')) throw new Error('Imported text contains a NUL character')
    return `'${value.replaceAll("'", "''")}'`
  }
  const tuple = (...values: (string | number | null)[]) => `(${values.map(quote).join(', ')})`

  if (book.id !== 1) throw new Error('Expected the existing single songbook to have ID 1')
  const categoryIds = new Set<number>()
  const songIds = new Set<number>()
  const lines = ['-- Apply to a newly migrated, empty Albins D1 database. No deletes or overwrites.']
  for (const category of book.categories) {
    if (categoryIds.has(category.id)) throw new Error(`Duplicate category ID ${category.id}`)
    categoryIds.add(category.id)
    lines.push(`INSERT INTO categories (id, name, "order") VALUES ${tuple(category.id, category.name, category.order)};`)
    for (const song of category.songs) {
      if (song.category !== category.id) throw new Error(`Invalid category for song ${song.id}`)
      if (songIds.has(song.id)) throw new Error(`Duplicate song ID ${song.id}`)
      songIds.add(song.id)
      lines.push('INSERT INTO songs (id, title, author, melody, content_html, category_id, page_number, negative_page_number, "order") VALUES ' +
        tuple(song.id, song.title, song.author, song.melody, song.content === null ? null : cleanLyrics(song.content), category.id,
          song.page_number, song.negative_page_number, song.order) + ';')
    }
  }
  lines.push(`UPDATE songbooks SET name = ${quote(book.name)} WHERE id = 1;`)
  return { sql: lines.join('\n') + '\n', categories: categoryIds.size, songs: songIds.size }
}
