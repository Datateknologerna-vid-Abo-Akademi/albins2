import { token } from '@albins/admin-kernel'
import type {
  FieldMeta,
  FieldOption,
  LocaleMeta,
  NavGroup,
  NavItem,
  ResourceAction,
  ResourceMeta,
  SessionUser,
} from '@albins/admin-contracts'
import { fieldMetas, humanizeField } from './field-meta.js'
import { validationFailure } from './http.js'
import type { ResourceDefinition } from './resource.js'
import type { Identity } from './tokens.js'

/**
 * The admin registry is a startup value. Plugins register their resources into
 * it during setup; the meta endpoint reads it per request.
 */
const DEFAULT_LOCALES: LocaleMeta[] = [{ code: 'en', label: 'English' }]

export class AdminRegistry {
  readonly basePath: string
  readonly locales: LocaleMeta[]
  readonly defaultLocale: string
  private readonly localeCodes: Set<string>
  private readonly resources = new Map<string, ResourceDefinition>()

  constructor(
    options: { basePath?: string; locales?: LocaleMeta[]; defaultLocale?: string } = {},
  ) {
    this.basePath = normalizeBasePath(options.basePath ?? '/admin')
    const locales = options.locales && options.locales.length > 0 ? options.locales : DEFAULT_LOCALES
    const seen = new Set<string>()
    this.locales = locales.map((locale) => {
      const code = locale.code.trim()
      if (code === '') throw new Error('admin(): locale code must not be empty')
      if (seen.has(code)) throw new Error(`admin(): duplicate locale code "${code}"`)
      seen.add(code)
      return { code, label: locale.label }
    })
    this.localeCodes = seen
    const defaultLocale = options.defaultLocale ?? this.locales[0]?.code
    if (defaultLocale === undefined || !seen.has(defaultLocale)) {
      throw new Error(
        `admin(): defaultLocale "${defaultLocale ?? ''}" is not one of the configured locales`,
      )
    }
    this.defaultLocale = defaultLocale
  }

  hasLocale(code: string): boolean {
    return this.localeCodes.has(code)
  }

  /** Returns the code when configured, otherwise throws the 422 locale error. */
  requireLocale(code: string): string {
    const value = code.trim()
    if (value !== '' && this.localeCodes.has(value)) return value
    throw validationFailure({
      locale: [
        `Unknown locale "${value}". Allowed locales: ${this.locales
          .map((locale) => locale.code)
          .join(', ')}`,
      ],
    })
  }

  register(definition: ResourceDefinition): void {
    const existing = this.resources.get(definition.name)
    if (existing) {
      throw new Error(`Resource "${definition.name}" is already registered`)
    }
    this.resources.set(definition.name, definition)
  }

  get(name: string): ResourceDefinition | undefined {
    return this.resources.get(name)
  }

  list(): ResourceDefinition[] {
    return [...this.resources.values()]
  }

  /** Every permission a role can be granted, including custom actions. */
  permissionOptions(): FieldOption[] {
    const options: FieldOption[] = [{ value: '*', label: 'All permissions' }]
    const seen = new Set<string>(['*'])
    for (const definition of this.resources.values()) {
      const wildcard = `${definition.name}.*`
      if (!seen.has(wildcard)) {
        seen.add(wildcard)
        options.push({ value: wildcard, label: `All ${definition.name} permissions` })
      }
      const entries: Array<[string, string]> = [
        [definition.permissions.view, 'Read'],
        [definition.permissions.create, 'Create'],
        [definition.permissions.update, 'Update'],
        [definition.permissions.delete, 'Delete'],
      ]
      for (const action of definition.actions) {
        entries.push([action.permission, action.label])
      }
      for (const [permission, label] of entries) {
        if (seen.has(permission)) continue
        seen.add(permission)
        options.push({
          value: permission,
          label: `${label} ${definition.name}`,
        })
      }
    }
    return options
  }

  permissionSet(): Set<string> {
    return new Set(this.permissionOptions().map((option) => option.value))
  }

  metas(identity: Identity): ResourceMeta[] {
    const can = (permission: string): boolean => identity.has(permission)
    return this.list()
      .filter((definition) => can(definition.permissions.view))
      .map((definition) => buildResourceMeta(definition, can))
  }

  nav(identity: Identity): NavGroup[] {
    const groups: NavGroup[] = []
    const byLabel = new Map<string, NavGroup>()
    const ungrouped: NavItem[] = []
    for (const definition of this.list()) {
      if (!identity.has(definition.permissions.view)) continue
      const item: NavItem = {
        label: definition.pluralLabel,
        resource: definition.name,
        ...(definition.icon !== undefined ? { icon: definition.icon } : {}),
      }
      if (definition.group === undefined) {
        ungrouped.push(item)
        continue
      }
      let group = byLabel.get(definition.group)
      if (!group) {
        group = { label: definition.group, items: [] }
        byLabel.set(definition.group, group)
        groups.push(group)
      }
      group.items.push(item)
    }
    return ungrouped.length > 0 ? [{ items: ungrouped }, ...groups] : groups
  }

  metaFor(definition: ResourceDefinition, identity: Identity): ResourceMeta {
    return buildResourceMeta(definition, (permission) => identity.has(permission))
  }
}

export const adminRegistryToken = token<AdminRegistry>('admin-registry')

export function createAdminRegistry(
  options: { basePath?: string; locales?: LocaleMeta[]; defaultLocale?: string } = {},
): AdminRegistry {
  return new AdminRegistry(options)
}

export function buildResourceMeta(
  definition: ResourceDefinition,
  can: (permission: string) => boolean,
): ResourceMeta {
  const fields: FieldMeta[] = fieldMetas(
    definition.table,
    definition.fields,
    definition.virtualFields,
  )
  const actions: ResourceAction[] = definition.actions.map((action) => ({ ...action }))
  return {
    name: definition.name,
    label: definition.label,
    pluralLabel: definition.pluralLabel,
    ...(definition.group !== undefined ? { group: definition.group } : {}),
    ...(definition.icon !== undefined ? { icon: definition.icon } : {}),
    idField: definition.idField,
    titleField: definition.titleField,
    fields,
    permissions: { ...definition.permissions },
    ...(definition.localized ? { localized: true } : {}),
    ...(definition.related.length > 0
      ? { related: definition.related.map((entry) => ({ ...entry })) }
      : {}),
    list: {
      columns: [...definition.list.columns],
      searchable: [...definition.list.searchable],
      sortable: [...definition.list.sortable],
      ...(definition.list.defaultSort !== undefined
        ? { defaultSort: { ...definition.list.defaultSort } }
        : {}),
    },
    ...(actions.length > 0 ? { actions } : {}),
    ...(definition.createDisabled ? { createDisabled: true } : {}),
    ...(definition.createHint !== undefined ? { createHint: definition.createHint } : {}),
    can: {
      view: can(definition.permissions.view),
      create: can(definition.permissions.create),
      update: can(definition.permissions.update),
      delete: can(definition.permissions.delete),
    },
  }
}

export function normalizeBasePath(basePath: string): string {
  const trimmed = basePath.trim()
  if (trimmed === '' || trimmed === '/') return '/admin'
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withLeading.replace(/\/+$/, '')
}

/** Human label for a permission string, used by external admin tooling. */
export function permissionLabel(permission: string): string {
  if (permission === '*') return 'All permissions'
  const [resource, action = ''] = permission.split('.')
  return `${humanizeField(action)} ${resource ?? ''}`.trim()
}

export type { SessionUser }
