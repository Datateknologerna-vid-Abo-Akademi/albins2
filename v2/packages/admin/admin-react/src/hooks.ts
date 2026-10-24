import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type {
  AdminMeta,
  JsonRecord,
  ListQuery,
  ListResult,
  LoginRequest,
  SessionResponse,
  SessionUser,
  SetupRequest,
} from '@albins/admin-contracts'
import type { ApiError } from './api/client'
import { queryKeys } from './api/keys'
import { useAdminApi } from './admin-context'
import { getRowId } from './lib/rows'

/* -------------------------------------------------------------------------- */
/* Query options, also usable from route loaders                              */
/* -------------------------------------------------------------------------- */

export function sessionQueryOptions(api: ReturnType<typeof useAdminApi>) {
  return queryOptions({
    queryKey: queryKeys.session(),
    queryFn: ({ signal }) => api.session(signal),
    staleTime: 30_000,
    retry: false,
  })
}

export function metaQueryOptions(api: ReturnType<typeof useAdminApi>) {
  return queryOptions({
    queryKey: queryKeys.meta(),
    queryFn: ({ signal }) => api.meta(signal),
    staleTime: 5 * 60_000,
  })
}

export function listQueryOptions(
  api: ReturnType<typeof useAdminApi>,
  resource: string,
  query: ListQuery | undefined,
) {
  return queryOptions({
    queryKey: queryKeys.list(resource, query),
    queryFn: ({ signal }) => api.list(resource, query, signal),
    staleTime: 15_000,
    // Keep the previous page only while staying on the same resource. A
    // switch to another resource must not show that resource's rows under the
    // new heading while its own query is still loading.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[2] === resource ? previousData : undefined,
  })
}

export function detailQueryOptions(
  api: ReturnType<typeof useAdminApi>,
  resource: string,
  id: string,
) {
  return queryOptions({
    queryKey: queryKeys.detail(resource, id),
    queryFn: ({ signal }) => api.get(resource, id, signal),
    staleTime: 15_000,
  })
}

export function optionListQueryOptions(
  api: ReturnType<typeof useAdminApi>,
  resource: string,
  search: string | undefined,
) {
  return queryOptions({
    queryKey: queryKeys.optionList(resource, search),
    queryFn: ({ signal }) => api.options(resource, search, signal),
    staleTime: 60_000,
  })
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                      */
/* -------------------------------------------------------------------------- */

export function useSessionQuery() {
  const api = useAdminApi()
  return useQuery(sessionQueryOptions(api))
}

export function useMetaQuery() {
  const api = useAdminApi()
  return useQuery(metaQueryOptions(api))
}

export function useResourceListQuery(resource: string, query: ListQuery | undefined) {
  const api = useAdminApi()
  return useQuery({
    ...listQueryOptions(api, resource, query),
    enabled: resource.trim() !== '',
  })
}

export function useResourceDetailQuery(resource: string, id: string, enabled = true) {
  const api = useAdminApi()
  return useQuery({
    ...detailQueryOptions(api, resource, id),
    enabled: enabled && resource !== '' && id !== '',
  })
}

export function useResourceOptionsQuery(resource: string, search?: string, enabled = true) {
  const api = useAdminApi()
  return useQuery({
    ...optionListQueryOptions(api, resource, search),
    enabled: enabled && resource !== '',
  })
}

/* -------------------------------------------------------------------------- */
/* Auth mutations                                                             */
/* -------------------------------------------------------------------------- */

export function useLoginMutation() {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<SessionUser, ApiError, LoginRequest>({
    mutationFn: (body) => api.login(body),
    onSuccess: (user) => {
      queryClient.setQueryData<SessionResponse>(queryKeys.session(), {
        user,
        setupRequired: false,
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.meta() })
    },
  })
}

export function useSetupMutation() {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<SessionUser, ApiError, SetupRequest>({
    mutationFn: (body) => api.setup(body),
    onSuccess: (user) => {
      queryClient.setQueryData<SessionResponse>(queryKeys.session(), {
        user,
        setupRequired: false,
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.meta() })
    },
  })
}

export function useLogoutMutation() {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<void, ApiError, void>({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      queryClient.clear()
      queryClient.setQueryData<SessionResponse>(queryKeys.session(), {
        user: null,
        setupRequired: false,
      })
    },
  })
}

/* -------------------------------------------------------------------------- */
/* Resource mutations                                                         */
/* -------------------------------------------------------------------------- */

function cacheRow(
  queryClient: ReturnType<typeof useQueryClient>,
  resource: string,
  idField: string,
  row: JsonRecord,
): void {
  const id = getRowId(row, idField)
  if (id !== null) queryClient.setQueryData(queryKeys.detail(resource, id), row)
  void queryClient.invalidateQueries({ queryKey: queryKeys.lists(resource) })
}

export function useCreateResourceMutation(resource: string, idField: string) {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<JsonRecord, ApiError, Record<string, unknown>>({
    mutationFn: (body) => api.create(resource, body),
    onSuccess: (row) => cacheRow(queryClient, resource, idField, row),
  })
}

export function useUpdateResourceMutation(resource: string, idField: string) {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<JsonRecord, ApiError, { id: string; body: Record<string, unknown> }>({
    mutationFn: ({ id, body }) => api.update(resource, id, body),
    onSuccess: (row) => cacheRow(queryClient, resource, idField, row),
  })
}

export function useDeleteResourceMutation(resource: string) {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<void, ApiError, string>({
    mutationFn: (id) => api.remove(resource, id),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.detail(resource, id) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.lists(resource) })
    },
  })
}

export function useResourceActionMutation(resource: string, idField: string) {
  const api = useAdminApi()
  const queryClient = useQueryClient()

  return useMutation<JsonRecord, ApiError, { id: string; action: string }>({
    mutationFn: ({ id, action }) => api.action(resource, id, action),
    onSuccess: (row) => cacheRow(queryClient, resource, idField, row),
  })
}

export type { AdminMeta, ListResult }
