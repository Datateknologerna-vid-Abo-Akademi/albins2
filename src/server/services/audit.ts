import { desc, lt, sql } from 'drizzle-orm'
import type { AuditAction, AuditChange, AuditEntry } from '../../shared/schemas'
import { auditLog } from '../db/schema'
import type { EditorIdentity } from '../middleware/access'
import { libraryDb } from './library'

type DB = ReturnType<typeof libraryDb>
type Row = Record<string, unknown>

const truncate = (value: string) => value.length > 160 ? `${value.slice(0, 159)}…` : value
const cell = (value: unknown): string | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') return truncate(value)
  return truncate(JSON.stringify(value))
}

/** Keeps lyrics out of the log but still shows that the text changed. */
function describeContent(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  return `${value.length} tecken`
}

/**
 * Field-by-field difference for a song or category. Only stored columns are
 * compared, so a log entry names exactly the fields that changed.
 */
export function describeChanges(before: Row, after: Row, fields: readonly string[]): AuditChange[] {
  const changes: AuditChange[] = []
  for (const field of fields) {
    const from = before[field] ?? null
    const to = after[field] ?? null
    if (from === to) continue
    const beforeText = field === 'content' ? describeContent(from) : cell(from)
    const afterText = field === 'content' ? describeContent(to) : cell(to)
    if (beforeText === afterText) continue
    changes.push({ field, before: beforeText, after: afterText })
  }
  return changes
}

export function auditValues(
  editor: EditorIdentity,
  action: AuditAction,
  label: string,
  entityId: number | ReturnType<typeof sql>,
  changes: AuditChange[],
) {
  return {
    at: Date.now(),
    actor: editor.email,
    subject: editor.subject,
    action,
    entityId,
    label: truncate(label),
    changes,
  }
}

/**
 * Creates need `last_insert_rowid()` because the row id does not exist until
 * the preceding statement in the same D1 batch has run. Batches are atomic, so
 * the id and the log entry always agree.
 */
export const newRowId = () => sql<number>`last_insert_rowid()`

export async function readAudit(db: DB, { before, limit }: { before?: number, limit: number }) {
  const rows = await db.select().from(auditLog)
    .where(before ? lt(auditLog.id, before) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(limit + 1)
  const more = rows.length > limit
  const page = more ? rows.slice(0, limit) : rows
  const entries: AuditEntry[] = page.map((row) => ({
    id: row.id,
    at: row.at,
    actor: row.actor,
    action: row.action as AuditEntry['action'],
    entityId: row.entityId,
    label: row.label,
    changes: row.changes,
  }))
  return { entries, nextBefore: more ? entries[entries.length - 1]?.id ?? null : null }
}
