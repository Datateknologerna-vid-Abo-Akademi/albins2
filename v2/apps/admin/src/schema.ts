/**
 * The single schema Drizzle Kit reads.
 *
 * Admin plugins own their tables and export them from a `./schema` subpath;
 * this file re-exports those and adds the Albins content tables. Column names
 * are snake_case and deliberately identical to the current public read path,
 * so the public API can query the same D1 database.
 */
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export * from '@albins/admin-auth/schema'

/** There is exactly one songbook, id 1. It is not an admin resource. */
export const songbooks = sqliteTable('songbooks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const categories = sqliteTable(
  'categories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    order: integer('order'),
    songbookId: integer('songbook_id')
      .notNull()
      .references(() => songbooks.id),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('categories_songbook_idx').on(table.songbookId)],
)

export const songs = sqliteTable(
  'songs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    melody: text('melody'),
    author: text('author'),
    contentHtml: text('content_html'),
    pageNumber: integer('page_number'),
    negativePageNumber: integer('negative_page_number'),
    order: integer('order'),
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('songs_category_idx').on(table.categoryId)],
)
