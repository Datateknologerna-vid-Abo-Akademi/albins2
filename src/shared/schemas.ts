import { z } from 'zod'

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const position = z.number().int().safe().nullable()
const html = z.string().max(80_000)

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  order: position,
})

export const songInputSchema = z.object({
  title: z.string().trim().min(1).max(300),
  categoryId: id,
  author: z.string().max(300).nullable(),
  melody: z.string().max(300).nullable(),
  content: html.nullable(),
  pageNumber: position,
  negativePageNumber: position,
  order: position,
})

const publicSongSchema = z.object({
  id,
  title: z.string(),
  audio: z.null(),
  author: z.string().nullable(),
  category: id,
  category_name: z.string(),
  content: z.string().nullable(),
  melody: z.string().nullable(),
  negative_page_number: position,
  order: position,
  page_number: position,
})

const publicCategorySchema = z.object({
  id,
  name: z.string(),
  order: position,
  songs: z.array(publicSongSchema),
})

export const songbookSchema = z.object({ id, name: z.string(), categories: z.array(publicCategorySchema) })

export const auditActions = [
  'song.create', 'song.update', 'song.delete',
  'category.create', 'category.update', 'category.delete',
] as const
export const auditActionSchema = z.enum(auditActions)
export const auditChangeSchema = z.object({ field: z.string(), before: z.string().nullable(), after: z.string().nullable() })
export const auditEntrySchema = z.object({
  id,
  at: z.number().int().nonnegative(),
  actor: z.string(),
  action: auditActionSchema,
  entityId: id,
  label: z.string(),
  changes: z.array(auditChangeSchema),
})
export const auditPageSchema = z.object({ entries: z.array(auditEntrySchema), nextBefore: id.nullable() })
export const auditQuerySchema = z.object({
  before: z.string().regex(/^\d{1,16}$/u).optional(),
  limit: z.string().regex(/^[1-9]\d{0,2}$/u).refine((value) => Number(value) <= 200).optional(),
})
export const sessionSchema = z.object({ token: z.string().min(1).max(2048) })
export const idParamSchema = z.object({ id: z.string().regex(/^[1-9]\d{0,15}$/).refine((value) => Number.isSafeInteger(Number(value))) })

export type SongInput = z.infer<typeof songInputSchema>
export type CategoryInput = z.infer<typeof categoryInputSchema>
export type SongbookSong = z.infer<typeof publicSongSchema>
export type SongbookCategory = z.infer<typeof publicCategorySchema>
export type Songbook = z.infer<typeof songbookSchema>
export type AuditAction = z.infer<typeof auditActionSchema>
export type AuditChange = z.infer<typeof auditChangeSchema>
export type AuditEntry = z.infer<typeof auditEntrySchema>
export type AuditPage = z.infer<typeof auditPageSchema>
