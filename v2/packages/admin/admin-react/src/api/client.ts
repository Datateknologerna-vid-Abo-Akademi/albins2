import type {
  AdminMeta,
  ApiResponse,
  ApiSuccess,
  FieldOption,
  JsonRecord,
  ListQuery,
  ListResult,
  LoginRequest,
  OptionsResult,
  SessionResponse,
  SessionUser,
  SetupRequest,
} from '@albins/admin-contracts'
import { isApiFailure } from '@albins/admin-contracts'

/** `fetch` shaped function, injectable so the dev mock needs no service worker. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** Field name to messages, extracted from a 422 response. */
export type FieldErrorMap = Record<string, string[]>

/**
 * One typed failure for every non-success answer from the admin API.
 *
 * `status` is 0 for transport failures. `details` is the raw `error.details`
 * payload; `fieldErrors` is a best-effort normalisation of it for forms.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }

  get fieldErrors(): FieldErrorMap {
    return normalizeFieldErrors(this.details)
  }

  /** 422 validation failure, the only failure the form renders inline. */
  get isValidation(): boolean {
    return this.status === 422 || this.code === 'VALIDATION_FAILED'
  }

  get isUnauthorized(): boolean {
    return this.status === 401
  }

  get isForbidden(): boolean {
    return this.status === 403
  }

  get isNotFound(): boolean {
    return this.status === 404
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Accepts the shapes a validation payload plausibly takes: `{ field: [msg] }`,
 * `{ field: "msg" }`, `{ field: { messages: [...] } }` and nested issue lists.
 * The backend owns the exact shape; the renderer degrades instead of crashing.
 */
export function normalizeFieldErrors(details: unknown): FieldErrorMap {
  if (!isRecord(details)) return {}
  const result: FieldErrorMap = {}

  const readMessages = (value: unknown): string[] => {
    if (typeof value === 'string') return value.trim() === '' ? [] : [value]
    if (Array.isArray(value)) return value.flatMap(readMessages)
    if (isRecord(value)) {
      if ('message' in value) return readMessages(value.message)
      if ('messages' in value) return readMessages(value.messages)
      if ('issues' in value) return readMessages(value.issues)
    }
    return []
  }

  for (const [field, value] of Object.entries(details)) {
    const messages = readMessages(value)
    if (messages.length > 0) result[field] = messages
  }

  if (Object.keys(result).length === 0 && 'issues' in details) {
    const issues = details.issues
    if (Array.isArray(issues)) {
      for (const issue of issues) {
        if (!isRecord(issue)) continue
        const path = issue.path
        const field = Array.isArray(path) ? path.join('.') : typeof path === 'string' ? path : ''
        if (field === '') continue
        const messages = readMessages(issue)
        if (messages.length > 0) result[field] = [...(result[field] ?? []), ...messages]
      }
    }
  }

  return result
}

export interface AdminApi {
  readonly basePath: string
  readonly rawFetch: FetchLike
  /** Content locale sent as `x-albins-locale`; undefined uses the server default. */
  getLocale(): string | undefined
  setLocale(locale: string | undefined): void
  /** Register a listener for 401 answers, used by the app to return to /login. */
  setUnauthorizedHandler(handler: (() => void) | undefined): void
  session(signal?: AbortSignal): Promise<SessionResponse>
  login(body: LoginRequest): Promise<SessionUser>
  logout(): Promise<void>
  setup(body: SetupRequest): Promise<SessionUser>
  meta(signal?: AbortSignal): Promise<AdminMeta>
  list(resource: string, query?: ListQuery, signal?: AbortSignal): Promise<ListResult>
  get(resource: string, id: string, signal?: AbortSignal): Promise<JsonRecord>
  create(resource: string, body: Record<string, unknown>): Promise<JsonRecord>
  update(resource: string, id: string, body: Record<string, unknown>): Promise<JsonRecord>
  remove(resource: string, id: string): Promise<void>
  action(resource: string, id: string, action: string): Promise<JsonRecord>
  options(resource: string, search?: string, signal?: AbortSignal): Promise<FieldOption[]>
}

export interface AdminApiOptions {
  /** Defaults to `/api`, same origin. Never point this at a remote host. */
  basePath?: string
  /** Defaults to the global fetch. The dev mock replaces this. */
  fetch?: FetchLike
  /** Initial content locale for content-scoped requests. */
  locale?: string
  onUnauthorized?: () => void
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: string
  signal?: AbortSignal
  /** False for session/bootstrap calls, which must render instead of redirect. */
  authRedirect?: boolean
}

function buildListQuery(query: ListQuery | undefined): string {
  if (!query) return ''
  const params = new URLSearchParams()
  if (query.page !== undefined) params.set('page', String(query.page))
  if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize))
  if (query.q !== undefined && query.q.trim() !== '') params.set('q', query.q.trim())
  if (query.sort !== undefined && query.sort !== '') params.set('sort', query.sort)
  if (query.dir !== undefined) params.set('dir', query.dir)
  for (const [field, value] of Object.entries(query.filter ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(`filter.${field}`, String(value))
    }
  }
  const encoded = params.toString()
  return encoded === '' ? '' : `?${encoded}`
}

function defaultMessage(status: number): string {
  if (status === 401) return 'Your session expired. Sign in again.'
  if (status === 403) return 'You do not have permission to do that.'
  if (status === 404) return 'That record no longer exists.'
  if (status === 409) return 'That change conflicts with the current data.'
  if (status === 422) return 'Some fields need attention.'
  if (status >= 500) return 'The server could not complete the request.'
  return `The request failed with status ${status}.`
}

/**
 * Create the typed admin API client.
 *
 * - same-origin credentials so the session cookie is sent
 * - every `ApiResponse` is unwrapped or thrown as `ApiError`
 * - 401 answers on data routes call the app's unauthorized handler
 */
export function createAdminApi(options: AdminApiOptions = {}): AdminApi {
  const basePath = (options.basePath ?? '/api').replace(/\/+$/, '')
  const fetchImpl: FetchLike = options.fetch ?? ((input, init) => fetch(input, init))
  let unauthorizedHandler = options.onUnauthorized
  let activeLocale = options.locale

  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'
    if (activeLocale !== undefined && activeLocale !== '') headers['x-albins-locale'] = activeLocale

    let response: Response
    try {
      response = await fetchImpl(`${basePath}${path}${init.query ?? ''}`, {
        method: init.method ?? 'GET',
        headers,
        credentials: 'same-origin',
        signal: init.signal,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error
      throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the admin API. Check your connection and try again.')
    }

    const text = await response.text()
    let payload: unknown = null
    if (text !== '') {
      try {
        payload = JSON.parse(text)
      } catch {
        payload = null
      }
    }

    if (response.status === 401 && init.authRedirect !== false) {
      unauthorizedHandler?.()
    }

    const body = payload as ApiResponse<T>

    if (!response.ok) {
      if (isApiFailure(body)) {
        throw new ApiError(response.status, body.error.code, body.error.message, body.error.details)
      }
      throw new ApiError(response.status, `HTTP_${response.status}`, defaultMessage(response.status))
    }

    if (isApiFailure(body)) {
      throw new ApiError(response.status, body.error.code, body.error.message, body.error.details)
    }

    if (payload === null) return undefined as T
    return (body as ApiSuccess<T>).data
  }

  const resourcePath = (resource: string): string => `/admin/resources/${encodeURIComponent(resource)}`
  const rowPath = (resource: string, id: string): string =>
    `${resourcePath(resource)}/${encodeURIComponent(id)}`

  return {
    basePath,
    rawFetch: fetchImpl,

    getLocale() {
      return activeLocale
    },

    setLocale(locale) {
      activeLocale = locale
    },

    setUnauthorizedHandler(handler) {
      unauthorizedHandler = handler
    },

    session(signal) {
      return request<SessionResponse>('/auth/session', { signal, authRedirect: false })
    },

    async login(body) {
      const result = await request<{ user: SessionUser }>('/auth/login', {
        method: 'POST',
        body,
        authRedirect: false,
      })
      return result.user
    },

    async logout() {
      await request<{ ok: true }>('/auth/logout', { method: 'POST' })
    },

    async setup(body) {
      const result = await request<{ user: SessionUser }>('/setup', {
        method: 'POST',
        body,
        authRedirect: false,
      })
      return result.user
    },

    meta(signal) {
      return request<AdminMeta>('/admin/meta', { signal })
    },

    list(resource, query, signal) {
      return request<ListResult>(resourcePath(resource), {
        query: buildListQuery(query),
        signal,
      })
    },

    get(resource, id, signal) {
      return request<JsonRecord>(rowPath(resource, id), { signal })
    },

    create(resource, body) {
      return request<JsonRecord>(resourcePath(resource), { method: 'POST', body })
    },

    update(resource, id, body) {
      return request<JsonRecord>(rowPath(resource, id), { method: 'PATCH', body })
    },

    async remove(resource, id) {
      await request<{ ok: true }>(rowPath(resource, id), { method: 'DELETE' })
    },

    action(resource, id, action) {
      return request<JsonRecord>(`${rowPath(resource, id)}/actions/${encodeURIComponent(action)}`, {
        method: 'POST',
      })
    },

    async options(resource, search, signal) {
      const params = new URLSearchParams()
      if (search !== undefined && search.trim() !== '') params.set('q', search.trim())
      const suffix = params.toString()
      const result = await request<OptionsResult>(
        `${resourcePath(resource)}/options${suffix === '' ? '' : `?${suffix}`}`,
        { signal },
      )
      return result.options
    },
  }
}
