import type { RequestContext } from '@albins/admin-kernel'
import type {
  JsonRecord,
  RelatedResourceMeta,
  ResourceAction,
  ResourcePermissions,
  SortMeta,
} from '@albins/admin-contracts'
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core'
import {
  isSensitiveField,
  primaryKeyField,
  tableColumns,
  type FieldOverride,
} from './field-meta.js'
import type { AdminRegistry } from './registry.js'
import type { Database, Identity } from './tokens.js'

/** A row as returned by a Drizzle select: keys are the table's JS field names. */
export type Row = Record<string, unknown>

/** Everything a resource hook or custom action needs for one request. */
export interface ResourceContext {
  readonly db: Database
  readonly scope: RequestContext
  readonly identity: Identity
  readonly registry: AdminRegistry
  /** Active content locale for this request. */
  readonly locale: string
}

export interface ActionContext extends ResourceContext {
  readonly row: Row
  readonly action: string
}

export type ActionHandler = (ctx: ActionContext) => Promise<Row>

export interface ResourceHooks {
  beforeCreate?(
    values: Record<string, unknown>,
    input: JsonRecord,
    ctx: ResourceContext,
  ): void | Promise<void>
  afterCreate?(row: Row, input: JsonRecord, ctx: ResourceContext): void | Promise<void>
  beforeUpdate?(
    changes: Record<string, unknown>,
    current: Row,
    input: JsonRecord,
    ctx: ResourceContext,
  ): void | Promise<void>
  afterUpdate?(
    row: Row,
    previous: Row,
    input: JsonRecord,
    ctx: ResourceContext,
  ): void | Promise<void>
  beforeDelete?(row: Row, ctx: ResourceContext): void | Promise<void>
  afterDelete?(row: Row, ctx: ResourceContext): void | Promise<void>
}

export interface ResourceListConfig {
  /** Field names shown in the list table. */
  columns: string[]
  /** Text fields the `q` parameter searches with LIKE. */
  searchable: string[]
  /** Fields accepted by the `sort` parameter. */
  sortable: string[]
  defaultSort?: SortMeta
}

export interface ResourceDefinition {
  readonly name: string
  readonly table: SQLiteTable
  readonly label: string
  readonly pluralLabel: string
  readonly group?: string
  readonly icon?: string
  /** Primary key field name, inferred from the Drizzle table. */
  readonly idField: string
  readonly titleField: string
  readonly list: ResourceListConfig
  readonly fields: Record<string, FieldOverride>
  /** Computed fields, not backed by table columns. */
  readonly virtualFields: Record<string, FieldOverride>
  /** Child resources related to this one, for detail-page links. */
  readonly related: readonly RelatedResourceMeta[]
  readonly permissions: ResourcePermissions
  readonly actions: readonly ResourceAction[]
  /** Creation happens through a custom route, not the generic create form. */
  readonly createDisabled: boolean
  /** Human hint shown when the generic create form is disabled. */
  readonly createHint?: string
  /** True when rows are scoped to the active content locale. */
  readonly localized: boolean
  /** Column that stores the locale for localized resources. */
  readonly localeField: string
  /**
   * Validates and coerces the create body. Returns the table values to insert.
   * The default implementation is the generic field parser.
   */
  readonly parseCreate?: (
    input: JsonRecord,
    ctx: ResourceContext,
  ) => Record<string, unknown> | Promise<Record<string, unknown>>
  readonly parseUpdate?: (
    input: JsonRecord,
    ctx: ResourceContext,
  ) => Record<string, unknown> | Promise<Record<string, unknown>>
  /**
   * Batch serialization; use it to load relations without an N+1 query and to
   * fill in `virtualFields` values.
   */
  readonly serializeMany?: (
    rows: readonly Row[],
    ctx: ResourceContext,
  ) => JsonRecord[] | Promise<JsonRecord[]>
  /** Custom action implementations keyed by action name. */
  readonly runAction?: Record<string, ActionHandler>
  readonly hooks?: ResourceHooks
}

export interface ResourceDefinitionInput {
  name: string
  table: SQLiteTable
  label?: string
  pluralLabel?: string
  group?: string
  icon?: string
  titleField?: string
  list?: Partial<ResourceListConfig>
  fields?: Record<string, FieldOverride>
  /**
   * Computed fields that do not map to table columns. They are readonly and are
   * never written by generic create/update; `serializeMany` supplies values.
   * They may appear in list columns but not in searchable/sortable.
   */
  virtualFields?: Record<string, FieldOverride>
  /**
   * Child resources related to this one. Validated for shape only: the
   * referenced resource may be registered by another plugin later.
   */
  related?: RelatedResourceMeta[]
  permissions?: Partial<ResourcePermissions>
  actions?: readonly ResourceAction[]
  /** Creation happens through a custom route, not the generic create form. */
  createDisabled?: boolean
  /** Human hint shown when the generic create form is disabled. */
  createHint?: string
  /** Opt in to per-locale rows. The table must have `localeField`. */
  localized?: boolean
  /** Locale column name. Defaults to `locale`. */
  localeField?: string
  parseCreate?: ResourceDefinition['parseCreate']
  parseUpdate?: ResourceDefinition['parseUpdate']
  serializeMany?: ResourceDefinition['serializeMany']
  runAction?: Record<string, ActionHandler>
  hooks?: ResourceHooks
}

const RESOURCE_NAME = /^[a-z][a-z0-9_-]*$/

/**
 * Declares an admin resource over an existing Drizzle table. Runs once at
 * startup: it validates the definition and freezes the derived metadata.
 */
export function defineResource(input: ResourceDefinitionInput): ResourceDefinition {
  const name = input.name.trim()
  if (!RESOURCE_NAME.test(name)) {
    throw new Error(`defineResource(): invalid resource name "${input.name}"`)
  }
  if (!input.table) throw new Error(`defineResource("${name}"): table is required`)

  const columns = tableColumns(input.table)
  const columnNames = Object.keys(columns)
  if (columnNames.length === 0) {
    throw new Error(`defineResource("${name}"): table has no columns`)
  }
  const { name: idField } = primaryKeyField(columns)
  const overrides = input.fields ?? {}
  const virtualFields = input.virtualFields ?? {}
  const allFieldNames = new Set([
    ...columnNames,
    ...Object.keys(overrides),
    ...Object.keys(virtualFields),
  ])
  if (Object.keys(virtualFields).length > 0 && input.serializeMany === undefined) {
    throw new Error(
      `defineResource("${name}"): virtualFields require serializeMany to supply their values`,
    )
  }
  for (const fieldName of Object.keys(virtualFields)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(fieldName)) {
      throw new Error(`defineResource("${name}"): invalid virtual field name "${fieldName}"`)
    }
    if (columns[fieldName] !== undefined) {
      throw new Error(
        `defineResource("${name}"): virtual field "${fieldName}" is a table column`,
      )
    }
    if (Object.prototype.hasOwnProperty.call(overrides, fieldName)) {
      throw new Error(
        `defineResource("${name}"): field "${fieldName}" is both a field override and a virtual field`,
      )
    }
  }

  const titleField =
    input.titleField ??
    pickTitleField(columnNames, idField) ??
    firstNonSensitive(columnNames)
  if (!titleField || !allFieldNames.has(titleField)) {
    throw new Error(`defineResource("${name}"): titleField "${titleField}" is not a field`)
  }
  if (Object.prototype.hasOwnProperty.call(virtualFields, titleField)) {
    throw new Error(
      `defineResource("${name}"): computed field "${titleField}" cannot be the title field`,
    )
  }

  const requestedColumns = input.list?.columns ?? defaultListColumns(columns, idField)
  for (const column of requestedColumns) {
    if (!allFieldNames.has(column)) {
      throw new Error(`defineResource("${name}"): list column "${column}" is not a field`)
    }
  }
  const requestedSearchable = input.list?.searchable ?? []
  for (const field of requestedSearchable) {
    if (!columnNames.includes(field)) {
      throw new Error(`defineResource("${name}"): searchable field "${field}" is not a column`)
    }
  }
  // Default sortable fields must be real columns; computed list columns are
  // display-only and cannot be sorted by SQL.
  const requestedSortable =
    input.list?.sortable ?? requestedColumns.filter((column) => columnNames.includes(column))
  for (const field of requestedSortable) {
    if (!columnNames.includes(field)) {
      throw new Error(`defineResource("${name}"): sortable field "${field}" is not a column`)
    }
  }
  const defaultSort = input.list?.defaultSort
  if (defaultSort && !requestedSortable.includes(defaultSort.field)) {
    throw new Error(
      `defineResource("${name}"): defaultSort field "${defaultSort.field}" is not sortable`,
    )
  }

  const localized = input.localized === true
  const localeField = input.localeField ?? 'locale'
  if (localized) {
    const localeColumn = columns[localeField]
    if (!localeColumn) {
      throw new Error(
        `defineResource("${name}"): localized resource needs a "${localeField}" column`,
      )
    }
  }

  const related: RelatedResourceMeta[] = (input.related ?? []).map((entry, index) => {
    const relatedResource = typeof entry.resource === 'string' ? entry.resource.trim() : ''
    const foreignKey = typeof entry.foreignKey === 'string' ? entry.foreignKey.trim() : ''
    if (relatedResource === '') {
      throw new Error(`defineResource("${name}"): related[${index}].resource is required`)
    }
    if (foreignKey === '') {
      throw new Error(`defineResource("${name}"): related[${index}].foreignKey is required`)
    }
    const value: RelatedResourceMeta = {
      resource: relatedResource,
      foreignKey,
      multiple: entry.multiple ?? true,
    }
    if (entry.label !== undefined) value.label = entry.label
    return value
  })

  const permissions: ResourcePermissions = {
    view: input.permissions?.view ?? `${name}.read`,
    create: input.permissions?.create ?? `${name}.create`,
    update: input.permissions?.update ?? `${name}.update`,
    delete: input.permissions?.delete ?? `${name}.delete`,
  }

  const actions = input.actions ?? []
  const actionNames = new Set<string>()
  for (const action of actions) {
    if (actionNames.has(action.name)) {
      throw new Error(`defineResource("${name}"): duplicate action "${action.name}"`)
    }
    actionNames.add(action.name)
  }
  for (const actionName of Object.keys(input.runAction ?? {})) {
    if (!actionNames.has(actionName)) {
      throw new Error(`defineResource("${name}"): handler for undeclared action "${actionName}"`)
    }
  }

  return {
    name,
    table: input.table,
    label: input.label ?? titleCase(name),
    pluralLabel: input.pluralLabel ?? `${input.label ?? titleCase(name)}s`,
    ...(input.group !== undefined ? { group: input.group } : {}),
    ...(input.icon !== undefined ? { icon: input.icon } : {}),
    idField,
    titleField,
    list: {
      columns: [...requestedColumns],
      searchable: [...requestedSearchable],
      sortable: [...requestedSortable],
      ...(defaultSort ? { defaultSort: { field: defaultSort.field, dir: defaultSort.dir } } : {}),
    },
    fields: overrides,
    virtualFields,
    related,
    permissions,
    actions: [...actions],
    createDisabled: input.createDisabled === true,
    ...(input.createHint !== undefined ? { createHint: input.createHint } : {}),
    localized,
    localeField,
    ...(input.parseCreate ? { parseCreate: input.parseCreate } : {}),
    ...(input.parseUpdate ? { parseUpdate: input.parseUpdate } : {}),
    ...(input.serializeMany ? { serializeMany: input.serializeMany } : {}),
    ...(input.runAction ? { runAction: input.runAction } : {}),
    ...(input.hooks ? { hooks: input.hooks } : {}),
  }
}

export function resourceColumn(
  definition: ResourceDefinition,
  field: string,
): SQLiteColumn | undefined {
  return tableColumns(definition.table)[field]
}

function pickTitleField(columnNames: string[], idField: string): string | undefined {
  const preferred = ['name', 'title', 'label', 'email', 'slug']
  for (const candidate of preferred) {
    if (columnNames.includes(candidate)) return candidate
  }
  return columnNames.find((column) => column !== idField)
}

function defaultListColumns(
  columns: Record<string, SQLiteColumn>,
  idField: string,
): string[] {
  return Object.entries(columns)
    .filter(([name, column]) => name !== idField && !column.primary && !isSensitiveField(name))
    .map(([name]) => name)
}

function firstNonSensitive(columnNames: string[]): string {
  const found = columnNames.find((column) => !isSensitiveField(column))
  if (found === undefined) {
    throw new Error('defineResource(): no usable title field')
  }
  return found
}

function titleCase(value: string): string {
  const spaced = value.replace(/[_-]+/g, ' ')
  const lower = spaced.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}
