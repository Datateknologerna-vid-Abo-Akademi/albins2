import {
  defineResource,
  parseResourceFields,
  type ResourceDefinition,
} from '@albins/admin-core'
import { categories } from '../schema.js'

/** The songbook is fixed at id 1 and is not editable from the admin. */
const SONGBOOK_ID = 1

/**
 * The categories resource.
 *
 * `songbookId` is hidden from the form and forced on create; on update it is
 * ignored so a category can never move to another songbook.
 */
export function createCategoriesResource(): ResourceDefinition {
  let resource: ResourceDefinition
  resource = defineResource({
    name: 'categories',
    table: categories,
    label: 'Category',
    pluralLabel: 'Categories',
    titleField: 'name',
    list: {
      columns: ['name', 'order', 'updatedAt'],
      searchable: ['name'],
      sortable: ['name', 'order', 'updatedAt'],
      defaultSort: { field: 'order', dir: 'asc' },
    },
    fields: {
      name: { required: true },
      songbookId: { hidden: true },
    },
    permissions: {
      view: 'categories.read',
      create: 'categories.create',
      update: 'categories.update',
      delete: 'categories.delete',
    },
    parseCreate: async (input) => {
      const values = parseResourceFields(resource, input, { partial: false })
      values.songbookId = SONGBOOK_ID
      return values
    },
    parseUpdate: async (input) => {
      const values = parseResourceFields(resource, input, { partial: true })
      delete values.songbookId
      return values
    },
  })
  return resource
}
