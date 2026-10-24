import type {
  FieldMeta,
  JsonRecord,
  JsonValue,
  ListQuery,
  ResourceAction,
  ResourceMeta,
  SessionUser,
} from '@albins/admin-contracts'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { useParams, useSearch } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ellipsis,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ApiError } from '../api/client'
import { DEFAULT_PAGE_SIZE } from '../api/keys'
import {
  useDeleteResourceMutation,
  useMetaQuery,
  useResourceActionMutation,
  useResourceListQuery,
  useResourceOptionsQuery,
} from '../hooks'
import { cn } from '../lib/cn'
import { errorMessage } from '../lib/errors'
import {
  formatCount,
  formatFieldValue,
  isEmptyValue,
  summarizeRichText,
  summarizeStructuredValue,
} from '../lib/format'
import { hasPermission } from '../lib/permissions'
import { getRowId, getRowTitle } from '../lib/rows'
import { useDebouncedValue } from '../lib/use-debounced-value'
import { AdminLink, useAdminNavigate } from '../components/ui/admin-link'
import { Badge } from '../components/ui/badge'
import { Button, buttonVariants } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { ConfirmDialog } from '../components/ui/confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu'
import { Combobox } from '../components/ui/combobox'
import { EmptyState } from '../components/ui/empty-state'
import { Input } from '../components/ui/input'
import { Notice } from '../components/ui/notice'
import { PageHeader } from '../components/ui/page-header'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Skeleton } from '../components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table'
import { useToast } from '../components/ui/toast'
import { ResourceAccessDenied, ResourceMissing } from '../components/resources/resource-states'

const PAGE_SIZES = [10, 25, 50, 100] as const

interface Pending {
  kind: 'delete' | 'action'
  row: JsonRecord
  action?: ResourceAction
}

function numberParam(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : fallback
}

/** Merge URL search for navigation, dropping defaults and empty values. */
function cleanSearch(raw: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...raw, ...patch }
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(merged)) {
    if (value === undefined || value === null || value === '') continue
    if (key === 'page' && Number(value) === 1) continue
    if (key === 'pageSize' && Number(value) === DEFAULT_PAGE_SIZE) continue
    result[key] = value
  }
  return result
}

function humanize(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (character) => character.toUpperCase())
}

/** Equality filters are derived from the meta: select, boolean and single relations. */
function filterFieldsFor(resource: ResourceMeta): FieldMeta[] {
  return resource.fields.filter((field) => {
    if (field.hidden === true || field.multiple === true || field.readonly === true) return false
    if (field.virtual === true) return false
    if (field.type === 'select' || field.type === 'boolean') {
      return (field.options?.length ?? 0) > 0 || field.type === 'boolean'
    }
    return (
      field.type === 'relation' &&
      field.relation !== undefined &&
      field.relation.multiple !== true
    )
  })
}

function FieldCell({
  field,
  value,
  title,
  resourceName,
  id,
}: {
  field: FieldMeta | undefined
  value: JsonValue | undefined
  title: boolean
  resourceName: string
  id: string | null
}) {
  const text = formatFieldValue(value, field)
  const muted = isEmptyValue(value)

  if (title) {
    const label = muted ? 'Untitled' : text
    if (id === null) return <span className="font-medium text-ink">{label}</span>
    return (
      <AdminLink
        to="/r/$resource/$id"
        params={{ resource: resourceName, id }}
        className="font-medium text-ink underline-offset-4 hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {label}
      </AdminLink>
    )
  }

  if (field?.type === 'boolean' && !muted) {
    return <Badge variant={value === true ? 'success' : 'neutral'}>{value === true ? 'Yes' : 'No'}</Badge>
  }
  if (field?.type === 'select' && !muted) {
    return <Badge variant="neutral">{text}</Badge>
  }
  if (field?.type === 'json' && !muted) {
    return <Badge variant="outline">{summarizeStructuredValue(value)}</Badge>
  }
  if (field?.widget === 'richtext' && !muted) {
    const excerpt = summarizeRichText(value)
    return (
      <span className="block max-w-[22rem] truncate text-ink" title={excerpt}>
        {excerpt}
      </span>
    )
  }

  return (
    <span
      className={cn(
        'block max-w-[22rem] truncate',
        muted ? 'text-muted' : 'text-ink',
        (field?.type === 'datetime' || field?.type === 'date' || field?.type === 'number') && 'cj-num',
        (field?.type === 'json' || field?.type === 'relation') && 'font-mono text-[12px]',
      )}
      title={muted ? undefined : text}
    >
      {text}
    </span>
  )
}

function FilterSelect({
  field,
  value,
  onChange,
}: {
  field: FieldMeta
  value: string
  onChange: (value: string) => void
}) {
  const options =
    field.type === 'boolean'
      ? [
          { value: 'true', label: 'Yes' },
          { value: 'false', label: 'No' },
        ]
      : (field.options ?? [])

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
        {field.label}
      </span>
      <Select
        value={value === '' ? '__any__' : value}
        onValueChange={(next) => onChange(next === '__any__' ? '' : next)}
      >
        <SelectTrigger
          data-testid={`filter-${field.name}`}
          aria-label={`Filter by ${field.label}`}
          className="h-7 w-auto min-w-24 gap-1 px-2 text-[12.5px]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__any__">Any</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function RelationFilter({
  field,
  value,
  onChange,
}: {
  field: FieldMeta
  value: string
  onChange: (value: string) => void
}) {
  const relation = field.relation
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 250)
  const optionsQuery = useResourceOptionsQuery(
    relation?.resource ?? '',
    debouncedSearch,
    relation !== undefined,
  )

  if (relation === undefined) return null

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
        {field.label}
      </span>
      <Combobox
        id={`filter-${field.name}`}
        ariaLabel={`Filter by ${field.label}`}
        className="w-44"
        options={optionsQuery.data ?? []}
        values={value === '' ? [] : [value]}
        onChange={(next) => onChange(next[0] ?? '')}
        onSearchChange={setSearch}
        loading={optionsQuery.isFetching}
        placeholder="Any"
        searchPlaceholder={`Search ${relation.resource}`}
        testId={`filter-${field.name}`}
      />
      {optionsQuery.isError ? (
        <span role="status" className="sr-only">
          Could not load filter options.
        </span>
      ) : null}
    </div>
  )
}

function ListSkeleton({ columns }: { columns: number }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: 7 }).map((_value, index) => (
          <div key={index} className="flex items-center gap-6 px-4 py-3">
            {Array.from({ length: columns }).map((_cell, cellIndex) => (
              <Skeleton key={cellIndex} className={cn('h-3.5', cellIndex === 0 ? 'w-40' : 'w-24')} />
            ))}
          </div>
        ))}
      </div>
    </Card>
  )
}

function Pagination({
  page,
  pageSize,
  pageCount,
  total,
  onPage,
  onPageSize,
}: {
  page: number
  pageSize: number
  pageCount: number
  total: number
  onPage: (page: number) => void
  onPageSize: (pageSize: number) => void
}) {
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, total)

  return (
    <div className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-[12px] text-muted" aria-live="polite">
        Showing <span className="cj-num text-ink">{rangeStart}</span> to{' '}
        <span className="cj-num text-ink">{rangeEnd}</span> of{' '}
        <span className="cj-num text-ink">{formatCount(total)}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-muted">Rows</span>
          <Select value={String(pageSize)} onValueChange={(value) => onPageSize(Number(value))}>
            <SelectTrigger aria-label="Rows per page" className="h-7 w-[70px] text-[12.5px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="text-[12px] text-muted">
          Page <span className="cj-num text-ink">{page}</span> of{' '}
          <span className="cj-num text-ink">{pageCount}</span>
        </span>
        <Button
          variant="outline"
          size="sm"
          data-testid="pagination-prev"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-testid="pagination-next"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  )
}

function ResourceList({ resource, user }: { resource: ResourceMeta; user: SessionUser }) {
  const navigate = useAdminNavigate()
  const toast = useToast()
  const rawSearch = useSearch({ strict: false }) as Record<string, unknown>
  const deleteMutation = useDeleteResourceMutation(resource.name)
  const actionMutation = useResourceActionMutation(resource.name, resource.idField)

  const filterFields = useMemo(() => filterFieldsFor(resource), [resource])
  const filterableNames = useMemo(() => new Set(filterFields.map((field) => field.name)), [filterFields])

  const page = numberParam(rawSearch.page, 1)
  const pageSize = Math.min(numberParam(rawSearch.pageSize, DEFAULT_PAGE_SIZE), 100)
  const urlQuery = typeof rawSearch.q === 'string' ? rawSearch.q : ''
  const urlSort = typeof rawSearch.sort === 'string' ? rawSearch.sort : ''
  const urlDir = rawSearch.dir === 'desc' ? 'desc' : rawSearch.dir === 'asc' ? 'asc' : ''

  const urlFilters = useMemo(() => {
    const filters: Record<string, string> = {}
    for (const [key, value] of Object.entries(rawSearch)) {
      if (!key.startsWith('filter.')) continue
      const name = key.slice('filter.'.length)
      if (filterableNames.has(name) && typeof value === 'string' && value !== '') filters[name] = value
    }
    return filters
  }, [rawSearch, filterableNames])

  const allowedSort = resource.list.sortable.includes(urlSort) ? urlSort : ''
  const effectiveSort = allowedSort !== '' ? allowedSort : (resource.list.defaultSort?.field ?? '')
  const effectiveDir =
    allowedSort !== ''
      ? urlDir === 'desc'
        ? 'desc'
        : 'asc'
      : (resource.list.defaultSort?.dir ?? 'asc')

  const apiQuery: ListQuery = {
    page,
    pageSize,
    ...(urlQuery === '' ? {} : { q: urlQuery }),
    ...(effectiveSort === '' ? {} : { sort: effectiveSort, dir: effectiveDir }),
    ...(Object.keys(urlFilters).length === 0 ? {} : { filter: urlFilters }),
  }

  const listQuery = useResourceListQuery(resource.name, apiQuery)
  const result = listQuery.data
  const rows = result?.rows ?? []

  const [queryInput, setQueryInput] = useState(urlQuery)
  useEffect(() => {
    setQueryInput(urlQuery)
  }, [urlQuery])

  const debouncedQuery = useDebouncedValue(queryInput, 300)
  const setSearch = (patch: Record<string, unknown>, options?: { replace?: boolean }) => {
    navigate('/r/$resource', { resource: resource.name }, cleanSearch(rawSearch, patch), options)
  }
  useEffect(() => {
    // Wait for the debounce to catch up with the input. Without this guard a
    // programmatic URL reset (Clear) can be undone by the previous query still
    // sitting in the debounced value.
    if (debouncedQuery !== queryInput) return
    if (debouncedQuery === urlQuery) return
    setSearch({ q: debouncedQuery, page: 1 }, { replace: true })
    // setSearch is recreated each render; the effect should only run when the
    // local query or the committed URL query changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, queryInput, urlQuery, resource.name])

  const [pending, setPending] = useState<Pending | null>(null)

  const activeFilters = Object.keys(urlFilters).length
  const hasListState = urlQuery !== '' || activeFilters > 0

  const clearListState = () => {
    setQueryInput('')
    navigate('/r/$resource', { resource: resource.name }, {})
  }

  const sortBy = (field: string) => {
    if (effectiveSort !== field) {
      setSearch({ sort: field, dir: 'asc', page: 1 })
      return
    }
    if (effectiveDir === 'asc') {
      setSearch({ sort: field, dir: 'desc', page: 1 })
      return
    }
    setSearch({ sort: undefined, dir: undefined, page: 1 })
  }

  const columns = useMemo<ColumnDef<JsonRecord>[]>(
    () =>
      resource.list.columns.map((name) => {
        const field = resource.fields.find((candidate) => candidate.name === name)
        return {
          id: name,
          header: field?.label ?? humanize(name),
          accessorFn: (row: JsonRecord) => row[name],
          cell: ({ row }) => (
            <FieldCell
              field={field}
              value={row.original[name]}
              title={name === resource.titleField}
              resourceName={resource.name}
              id={getRowId(row.original, resource.idField)}
            />
          ),
        }
      }),
    [resource],
  )

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
  })

  const allowedActions = (resource.actions ?? []).filter((action) => hasPermission(user, action.permission))
  const canEdit = resource.can.update
  const canDelete = resource.can.delete
  const showActions = canEdit || canDelete || allowedActions.length > 0

  const confirmPending = () => {
    if (pending === null) return
    const id = getRowId(pending.row, resource.idField)
    if (id === null) {
      toast.toast({
        title: 'Cannot address this row',
        description: `The row has no "${resource.idField}" value.`,
        variant: 'error',
      })
      setPending(null)
      return
    }
    if (pending.kind === 'delete') {
      deleteMutation.mutate(id, {
        onSuccess: () => {
          toast.toast({ title: `${resource.label} deleted`, variant: 'success' })
          setPending(null)
        },
        onError: (error) => {
          toast.toast({ title: 'Delete failed', description: errorMessage(error), variant: 'error' })
        },
      })
      return
    }
    if (pending.action !== undefined) {
      const action = pending.action
      actionMutation.mutate(
        { id, action: action.name },
        {
          onSuccess: () => {
            toast.toast({ title: `${action.label} complete`, variant: 'success' })
            setPending(null)
          },
          onError: (error) => {
            toast.toast({ title: `${action.label} failed`, description: errorMessage(error), variant: 'error' })
          },
        },
      )
    }
  }

  const total = result?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const createDisabled = resource.createDisabled === true
  const createHint =
    resource.createHint ?? 'Creating records from the admin is disabled for this resource.'

  const header = (
    <PageHeader
      title={resource.pluralLabel}
      description={
        result === undefined
          ? `Manage ${resource.pluralLabel.toLowerCase()}.`
          : `${formatCount(total)} ${total === 1 ? 'record' : 'records'} in this deployment.`
      }
      breadcrumbs={[{ label: 'Overview', to: '/' }, { label: resource.pluralLabel }]}
      actions={
        createDisabled ? (
          <span
            title={createHint}
            data-testid="list-create-disabled"
            className="inline-flex max-w-[min(420px,60vw)] items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-left text-[11.5px] leading-snug text-muted"
          >
            <Info aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="whitespace-normal">{createHint}</span>
          </span>
        ) : resource.can.create ? (
          <AdminLink
            to="/r/$resource/new"
            params={{ resource: resource.name }}
            className={buttonVariants({ size: 'md' })}
            data-testid="list-create"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            New {resource.label.toLowerCase()}
          </AdminLink>
        ) : undefined
      }
    />
  )

  if (resource.can.view === false) {
    return <ResourceAccessDenied resourceLabel={resource.pluralLabel} />
  }

  if (listQuery.isError) {
    const error = listQuery.error
    if (error instanceof ApiError && error.status === 403) {
      return <ResourceAccessDenied resourceLabel={resource.pluralLabel} />
    }
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Notice variant="error" title="Could not load records" testId="list-error">
          {errorMessage(error)}
        </Notice>
        <div>
          <Button variant="outline" onClick={() => void listQuery.refetch()}>
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Try again
          </Button>
        </div>
      </div>
    )
  }

  if (listQuery.isPending) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <ListSkeleton columns={Math.min(resource.list.columns.length, 5)} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {header}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-44 flex-1 sm:max-w-72">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
              />
              <Input
                type="search" data-testid="list-search"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                placeholder={`Search ${resource.pluralLabel.toLowerCase()}`}
                aria-label={`Search ${resource.pluralLabel}`}
                className="pl-8 pr-8"
              />
              {queryInput !== '' ? (
                <button
                  type="button"
                  data-testid="list-search-clear" aria-label="Clear search"
                  onClick={() => {
                    setQueryInput('')
                    setSearch({ q: undefined, page: 1 })
                  }}
                  className="absolute right-1.5 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              ) : null}
            </div>
            {filterFields.map((field) =>
              field.type === 'relation' ? (
                <RelationFilter
                  key={field.name}
                  field={field}
                  value={urlFilters[field.name] ?? ''}
                  onChange={(value) => {
                    setSearch({
                      [`filter.${field.name}`]: value === '' ? undefined : value,
                      page: 1,
                    })
                  }}
                />
              ) : (
                <FilterSelect
                  key={field.name}
                  field={field}
                  value={urlFilters[field.name] ?? ''}
                  onChange={(value) => {
                    setSearch({
                      [`filter.${field.name}`]: value === '' ? undefined : value,
                      page: 1,
                    })
                  }}
                />
              ),
            )}
            {hasListState ? (
              <Button variant="ghost" size="sm" data-testid="list-clear" onClick={clearListState}>
                Clear
              </Button>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-2 lg:justify-end">
            <span
              className="flex min-h-5 items-center gap-1.5 text-[11px] text-muted"
              aria-live="polite"
            >
              {listQuery.isFetching ? (
                <>
                  <span className="cj-spinner size-3 text-muted" aria-hidden="true" />
                  Updating
                </>
              ) : null}
            </span>
            <Button
              variant="ghost"
              size="icon"
              data-testid="list-refresh" aria-label="Refresh records"
              onClick={() => void listQuery.refetch()}
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </div>

        <div aria-busy={listQuery.isFetching || undefined}>
          <Table data-testid="resource-table">
            <TableHeader>
              <TableRow>
                {table.getHeaderGroups()[0]?.headers.map((tableHeader) => {
                  const name = tableHeader.column.id
                  const sortable = resource.list.sortable.includes(name)
                  const isSorted = effectiveSort === name
                  return (
                    <TableHead
                      key={name}
                      aria-sort={
                        isSorted
                          ? effectiveDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : sortable
                            ? 'none'
                            : undefined
                      }
                    >
                      {sortable ? (
                        <button
                          type="button"
                          onClick={() => sortBy(name)}
                          className="inline-flex items-center gap-1 rounded-sm uppercase tracking-[0.08em] transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          {tableHeader.column.columnDef.header as string}
                          {isSorted ? (
                            effectiveDir === 'asc' ? (
                              <ArrowUp aria-hidden="true" className="size-3" />
                            ) : (
                              <ArrowDown aria-hidden="true" className="size-3" />
                            )
                          ) : (
                            <ArrowUpDown aria-hidden="true" className="size-3 opacity-50" />
                          )}
                        </button>
                      ) : (
                        (tableHeader.column.columnDef.header as string)
                      )}
                    </TableHead>
                  )
                })}
                {showActions ? (
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns.length + (showActions ? 1 : 0)} className="p-0">
                    {hasListState ? (
                      <EmptyState
                        testId="list-empty"
                        icon={<Search aria-hidden="true" className="size-4" />}
                        title="No matches"
                        description="No records match the current search and filters."
                        action={
                          <Button variant="outline" onClick={clearListState}>
                            Clear search and filters
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        testId="list-empty"
                        title={`No ${resource.pluralLabel.toLowerCase()} yet`}
                        description={
                          resource.can.create
                            ? `Create the first ${resource.label.toLowerCase()} to see it here.`
                            : 'Nothing has been added yet, and your account cannot create records.'
                        }
                        action={
                          resource.can.create ? (
                            <AdminLink
                              to="/r/$resource/new"
                              params={{ resource: resource.name }}
                              className={buttonVariants({ variant: 'outline' })}
                            >
                              <Plus aria-hidden="true" className="size-3.5" />
                              New {resource.label.toLowerCase()}
                            </AdminLink>
                          ) : undefined
                        }
                      />
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const id = getRowId(row.original, resource.idField)
                  const title = getRowTitle(row.original, resource.titleField, resource.idField)
                  return (
                    <TableRow
                      key={row.id}
                      data-testid={id !== null ? `row-${id}` : undefined}
                      className={cn(id !== null && 'cursor-pointer hover:bg-surface-2/60')}
                      onClick={() => {
                        if (id !== null) {
                          navigate('/r/$resource/$id', { resource: resource.name, id })
                        }
                      }}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                      {showActions ? (
                        <TableCell className="text-right" onClick={(event) => event.stopPropagation()}>
                          <div className="flex items-center justify-end gap-0.5">
                            {allowedActions.slice(0, 2).map((action) => (
                              <Button
                                key={action.name}
                                size="sm"
                                variant="secondary"
                                className={cn(
                                  action.destructive === true &&
                                    'border-danger/40 text-danger hover:bg-danger-soft',
                                )}
                                data-testid={`action-${action.name}`}
                                onClick={() => setPending({ kind: 'action', row: row.original, action })}
                              >
                                {action.label}
                              </Button>
                            ))}
                            {allowedActions.length > 2 ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" aria-label="More actions">
                                    <Ellipsis aria-hidden="true" className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {allowedActions.slice(2).map((action) => (
                                    <DropdownMenuItem
                                      key={action.name}
                                      destructive={action.destructive === true}
                                      data-testid={`action-overflow-${action.name}`}
                                      onSelect={() =>
                                        setPending({ kind: 'action', row: row.original, action })
                                      }
                                    >
                                      {action.label}
                                    </DropdownMenuItem>
                                  ))}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                            {canEdit && id !== null ? (
                              <AdminLink
                                to="/r/$resource/$id"
                                params={{ resource: resource.name, id }}
                                data-testid="edit-row"
                                aria-label={`Edit ${title}`}
                                title="Edit"
                                className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                              >
                                <Pencil aria-hidden="true" className="size-3.5" />
                              </AdminLink>
                            ) : null}
                            {canDelete && id !== null ? (
                              <button
                                type="button"
                                data-testid="delete-row"
                                aria-label={`Delete ${title}`}
                                title="Delete"
                                onClick={() => setPending({ kind: 'delete', row: row.original })}
                                className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                              >
                                <Trash aria-hidden="true" className="size-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>

        {total > 0 ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            pageCount={pageCount}
            total={total}
            onPage={(next) => setSearch({ page: Math.min(Math.max(1, next), pageCount) })}
            onPageSize={(next) => setSearch({ pageSize: next, page: 1 })}
          />
        ) : null}
      </Card>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        title={
          pending?.kind === 'delete'
            ? `Delete ${resource.label.toLowerCase()}?`
            : `${pending?.action?.label ?? 'Run action'}?`
        }
        description={
          pending?.kind === 'delete'
            ? `The record "${getRowTitle(pending.row, resource.titleField, resource.idField)}" will be permanently removed.`
            : (pending?.action?.confirm ??
              pending?.action?.label ??
              'Run this action on the selected record?')
        }
        confirmLabel={pending?.kind === 'delete' ? 'Delete' : (pending?.action?.label ?? 'Run')}
        destructive={pending?.kind === 'delete' || pending?.action?.destructive === true}
        loading={deleteMutation.isPending || actionMutation.isPending}
        onConfirm={confirmPending}
      />
    </div>
  )
}

export default function ResourceListPage() {
  const metaQuery = useMetaQuery()
  const params = useParams({ strict: false }) as { resource?: string }
  const meta = metaQuery.data
  const resourceName = params.resource ?? ''

  if (meta === undefined) return null
  const resource = meta.resources.find((candidate) => candidate.name === resourceName)
  if (resource === undefined) return <ResourceMissing resourceName={resourceName} />
  return <ResourceList resource={resource} user={meta.user} />
}
