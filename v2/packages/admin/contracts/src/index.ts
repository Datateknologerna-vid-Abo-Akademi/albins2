/**
 * Shared wire types for the Albins admin API.
 *
 * This package is intentionally platform-free and dependency-free. The worker,
 * the admin UI and third-party admin renderers all import these types so that
 * the API contract has exactly one definition.
 */

export type JsonPrimitive = string | number | boolean | null

export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }

export type JsonRecord = { [key: string]: JsonValue }

/** Field kinds understood by the default admin renderer. */
export type FieldType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'password'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'select'
  | 'json'
  | 'relation'

export type NavTargetKind = 'page' | 'url' | 'anchor'

/** A navigation item stored in a nav field. */
export interface ContentNavItem {
  id: string
  label: string
  target: {
    kind: NavTargetKind
    pageId?: string
    url?: string
    anchor?: string
  }
  children?: ContentNavItem[]
}

export interface FieldOption {
  value: string
  label: string
}

export interface RelationMeta {
  /** Resource name the relation points at. */
  resource: string
  multiple: boolean
}

/**
 * A child resource related to this one, for example sessions belonging to a
 * user. Renderers can link to the child resource filtered by `foreignKey`.
 */
export interface RelatedResourceMeta {
  resource: string
  /** Child resource field that stores the parent id. */
  foreignKey: string
  label?: string
  /** True when the parent can have many children. Defaults to true. */
  multiple?: boolean
}

/** Everything the admin renderer needs to draw one field. */
export interface FieldMeta {
  name: string
  label: string
  type: FieldType
  required: boolean
  readonly?: boolean
  hidden?: boolean
  placeholder?: string
  help?: string
  options?: FieldOption[]
  relation?: RelationMeta
  /** Multi-value field (array of ids for relations, array of strings for selects). */
  multiple?: boolean
  /** Named renderer widget, for example 'richtext' or 'nav'. */
  widget?: string
  /** Computed field: supplied by serializeMany, never read from a column. */
  virtual?: boolean
  /** Only shown on the create form, never serialized back. */
  createOnly?: boolean
  min?: number
  max?: number
  step?: number
}

export interface SortMeta {
  field: string
  dir: 'asc' | 'desc'
}

/** A resource level action, such as publishing an event. */
export interface ResourceAction {
  name: string
  label: string
  permission: string
  /** Renderer must ask for confirmation before sending the request. */
  confirm?: string
  destructive?: boolean
}

export interface ResourcePermissions {
  view: string
  create: string
  update: string
  delete: string
}

export interface ResourceListMeta {
  columns: string[]
  searchable: string[]
  sortable: string[]
  defaultSort?: SortMeta
}

/**
 * A resource as exposed to any admin renderer.
 *
 * `can` is the current user's effective permission for each action. It is a
 * convenience for rendering only: the server enforces every permission again.
 */
export interface ResourceMeta {
  name: string
  label: string
  pluralLabel: string
  group?: string
  icon?: string
  /** Field used as the human label for a row (list links, relation options). */
  titleField: string
  /** Primary key field name, used to address rows for edit, delete and actions. */
  idField: string
  /** True when list/create/options are scoped to the active content locale. */
  localized?: boolean
  fields: FieldMeta[]
  /** Child resources related to this one, for detail-page links. */
  related?: RelatedResourceMeta[]
  permissions: ResourcePermissions
  list: ResourceListMeta
  actions?: ResourceAction[]
  /** Creation happens through a custom route, not the generic create form. */
  createDisabled?: boolean
  /** Human hint shown when the generic create form is disabled. */
  createHint?: string
  can: {
    view: boolean
    create: boolean
    update: boolean
    delete: boolean
  }
}

export interface NavItem {
  label: string
  resource: string
  icon?: string
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}

export interface SessionUser {
  id: string
  email: string
  name: string | null
  isSuperuser: boolean
  roles: string[]
  permissions: string[]
}

export interface LocaleMeta {
  code: string
  label: string
}

export interface AdminMeta {
  resources: ResourceMeta[]
  nav: NavGroup[]
  user: SessionUser
  /** Locales the admin can edit content in. */
  locales: LocaleMeta[]
  defaultLocale: string
}

/** Public read model for a published page. */
export interface PublicPage {
  id: string
  locale: string
  title: string
  slug: string
  summary: string | null
  content: string
  seoTitle: string | null
  seoDescription: string | null
  publishedAt: string | null
  updatedAt: string
}

/** Public read model for one navigation tree. */
export interface PublicNavigation {
  locale: string
  handle: string
  items: ContentNavItem[]
}

export interface OptionsResult {
  options: FieldOption[]
}

export interface ListResult {
  rows: JsonRecord[]
  total: number
  page: number
  pageSize: number
}

export interface ListQuery {
  page?: number
  pageSize?: number
  q?: string
  sort?: string
  dir?: 'asc' | 'desc'
  filter?: Record<string, string>
}

export interface LoginRequest {
  email: string
  password: string
}

export interface SetupRequest {
  email: string
  password: string
  name?: string
  setupToken: string
}

export interface SessionResponse {
  user: SessionUser | null
  /** True when no user exists yet, so the setup form should be shown. */
  setupRequired: boolean
}

export interface ApiSuccess<T> {
  data: T
}

export interface ApiFailure {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure

export function isApiFailure<T>(value: ApiResponse<T>): value is ApiFailure {
  return typeof value === 'object' && value !== null && 'error' in value
}

/**
 * Permission strings use `<resource>.<action>` for the four CRUD actions and
 * for custom actions (`event.publish`). `*` grants everything and
 * `<resource>.*` grants every action on one resource.
 */
export interface PermissionCheck {
  permission: string
}
