import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { AuditChange } from '../../shared/schemas'

export const songbooks = sqliteTable('songbooks', {
  id: integer().primaryKey(),
  name: text().notNull(),
})

export const categories = sqliteTable('categories', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  order: integer(),
})

export const songs = sqliteTable('songs', {
  id: integer().primaryKey({ autoIncrement: true }),
  title: text().notNull(),
  author: text(),
  melody: text(),
  content: text('content_html'),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
  pageNumber: integer('page_number'),
  negativePageNumber: integer('negative_page_number'),
  order: integer(),
}, (table) => [index('songs_category_idx').on(table.categoryId)])

// Triggers rotate the revision within the same transaction as each content write.
export const revisions = sqliteTable('songbook_revision', {
  id: integer().primaryKey(),
  version: text().notNull(),
})

// Every content write records the Access identity that made it. Audit rows are
// written in the same D1 batch as the change, so they cannot drift apart.
export const auditLog = sqliteTable('audit_log', {
  id: integer().primaryKey({ autoIncrement: true }),
  at: integer().notNull(),
  actor: text().notNull(),
  subject: text().notNull(),
  action: text().notNull(),
  entityId: integer('entity_id').notNull(),
  label: text().notNull(),
  changes: text({ mode: 'json' }).$type<AuditChange[]>().notNull().default([]),
}, (table) => [index('audit_at_idx').on(table.at), index('audit_entity_idx').on(table.entityId)])
