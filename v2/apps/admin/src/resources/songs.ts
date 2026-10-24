import {
  defineResource,
  parseResourceFields,
  type ResourceDefinition,
} from '@albins/admin-core'
import { sanitizeRichText } from '@albins/admin-richtext'
import { songs } from '../schema.js'

/**
 * The songs resource.
 *
 * `contentHtml` is editor HTML, so every write goes through
 * `sanitizeRichText`; the admin API is the only write path, which keeps the
 * stored lyrics safe regardless of what the browser sends.
 */
export function createSongsResource(): ResourceDefinition {
  let resource: ResourceDefinition
  resource = defineResource({
    name: 'songs',
    table: songs,
    label: 'Song',
    pluralLabel: 'Songs',
    titleField: 'title',
    list: {
      columns: ['title', 'pageNumber', 'order', 'updatedAt'],
      searchable: ['title', 'author', 'melody'],
      sortable: ['title', 'pageNumber', 'order', 'updatedAt'],
      defaultSort: { field: 'order', dir: 'asc' },
    },
    fields: {
      title: { required: true },
      categoryId: {
        type: 'relation',
        relation: { resource: 'categories', multiple: false },
        required: true,
      },
      contentHtml: { type: 'text', widget: 'richtext', label: 'Lyrics' },
    },
    permissions: {
      view: 'songs.read',
      create: 'songs.create',
      update: 'songs.update',
      delete: 'songs.delete',
    },
    parseCreate: async (input) => {
      const values = parseResourceFields(resource, input, { partial: false })
      if (typeof values.contentHtml === 'string') {
        values.contentHtml = sanitizeRichText(values.contentHtml)
      }
      return values
    },
    parseUpdate: async (input) => {
      const values = parseResourceFields(resource, input, { partial: true })
      if (typeof values.contentHtml === 'string') {
        values.contentHtml = sanitizeRichText(values.contentHtml)
      }
      return values
    },
  })
  return resource
}
