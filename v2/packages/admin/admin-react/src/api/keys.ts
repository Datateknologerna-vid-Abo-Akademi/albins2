import type { ListQuery } from '@albins/admin-contracts'

/**
 * Query key helpers.
 *
 * Every key starts with `albins-admin` so the app can clear renderer data without
 * touching unrelated caches. Resource keys are hierarchical:
 *
 *   ['albins-admin', 'resource', name, 'list', query]
 *   ['albins-admin', 'resource', name, 'detail', id]
 *   ['albins-admin', 'resource', name, 'options', search]
 *
 * so `queryKeys.resource(name)` invalidates everything for one resource, and
 * `queryKeys.lists(name)` invalidates every cached page of its list.
 */

export interface NormalizedListQuery {
  page: number
  pageSize: number
  q: string
  sort: string
  dir: string
  filter: [string, string][]
}

export const DEFAULT_PAGE_SIZE = 25

export function normalizeListQuery(query: ListQuery | undefined): NormalizedListQuery {
  const filter = Object.entries(query?.filter ?? {})
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .sort(([a], [b]) => a.localeCompare(b))
  return {
    page: query?.page ?? 1,
    pageSize: query?.pageSize ?? DEFAULT_PAGE_SIZE,
    q: query?.q?.trim() ?? '',
    sort: query?.sort ?? '',
    dir: query?.dir ?? '',
    filter,
  }
}

export const queryKeys = {
  all: () => ['albins-admin'] as const,
  session: () => ['albins-admin', 'session'] as const,
  meta: () => ['albins-admin', 'meta'] as const,
  resources: () => ['albins-admin', 'resource'] as const,
  resource: (resource: string) => ['albins-admin', 'resource', resource] as const,
  lists: (resource: string) => ['albins-admin', 'resource', resource, 'list'] as const,
  list: (resource: string, query?: ListQuery) =>
    ['albins-admin', 'resource', resource, 'list', normalizeListQuery(query)] as const,
  details: (resource: string) => ['albins-admin', 'resource', resource, 'detail'] as const,
  detail: (resource: string, id: string) =>
    ['albins-admin', 'resource', resource, 'detail', id] as const,
  options: (resource: string) => ['albins-admin', 'resource', resource, 'options'] as const,
  optionList: (resource: string, search?: string) =>
    ['albins-admin', 'resource', resource, 'options', search?.trim() ?? ''] as const,
}
