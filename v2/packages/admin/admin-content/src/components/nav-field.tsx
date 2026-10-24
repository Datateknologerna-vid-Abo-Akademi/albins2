import {
  Button,
  cn,
  Input,
  Label,
  Notice,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useResourceDetailQuery,
  useResourceOptionsQuery,
} from '@albins/admin-react'
import type { ContentNavItem, FieldOption, NavTargetKind } from '@albins/admin-contracts'
import { ArrowDown, ArrowUp, Plus, Trash } from 'lucide-react'
import { useMemo } from 'react'
import { createId } from '../lib/id'

const TARGET_KINDS: Array<{ value: NavTargetKind; label: string }> = [
  { value: 'page', label: 'Page' },
  { value: 'url', label: 'URL' },
  { value: 'anchor', label: 'Section anchor' },
]

function isNavItem(value: unknown): value is ContentNavItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ContentNavItem).id === 'string' &&
    typeof (value as ContentNavItem).label === 'string' &&
    typeof (value as ContentNavItem).target === 'object' &&
    (value as ContentNavItem).target !== null
  )
}

function parseItems(raw: unknown): { items: ContentNavItem[]; invalid: boolean } {
  if (typeof raw !== 'string' || raw.trim() === '') return { items: [], invalid: false }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return { items: [], invalid: true }
    return { items: parsed.filter(isNavItem), invalid: false }
  } catch {
    return { items: [], invalid: true }
  }
}

function anchorsFromHtml(html: string): FieldOption[] {
  if (html === '' || typeof DOMParser === 'undefined') return []
  const document = new DOMParser().parseFromString(html, 'text/html')
  const seen = new Set<string>()
  const options: FieldOption[] = []
  for (const heading of document.querySelectorAll('h1, h2, h3, h4')) {
    const id = heading.getAttribute('id') ?? ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    options.push({ value: id, label: heading.textContent?.trim() || id })
  }
  return options
}

interface PageSelectProps {
  id: string
  value: string | undefined
  options: readonly FieldOption[]
  disabled?: boolean
  onChange: (value: string) => void
}

function PageSelect({ id, value, options, disabled = false, onChange }: PageSelectProps) {
  return (
    <Select value={value === '' ? undefined : value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="h-8 w-full text-[12.5px]">
        <SelectValue placeholder={options.length === 0 ? 'No pages available' : 'Choose a page'} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

interface NavItemEditorProps {
  item: ContentNavItem
  index: number
  count: number
  pageOptions: readonly FieldOption[]
  disabled: boolean
  onChange: (item: ContentNavItem) => void
  onRemove: () => void
  onMove: (direction: -1 | 1) => void
}

function NavItemEditor({
  item,
  index,
  count,
  pageOptions,
  disabled,
  onChange,
  onRemove,
  onMove,
}: NavItemEditorProps) {
  const pageId = typeof item.target.pageId === 'string' ? item.target.pageId : ''
  const anchorPage = useResourceDetailQuery('pages', pageId, pageId !== '')
  const anchors = useMemo(() => {
    const content = anchorPage.data?.content
    return typeof content === 'string' ? anchorsFromHtml(content) : []
  }, [anchorPage.data])

  const updateTarget = (patch: Partial<ContentNavItem['target']>) => {
    onChange({ ...item, target: { ...item.target, ...patch } })
  }

  const setKind = (kind: NavTargetKind) => {
    onChange({ ...item, target: { kind } })
  }

  const setPage = (kind: 'page' | 'anchor', pageIdValue: string) => {
    // Start from a clean target: switching pages must not keep a stale anchor.
    onChange({ ...item, target: { kind, pageId: pageIdValue } })
  }

  return (
    <div
      data-testid={`nav-item-${index}`}
      className="rounded-md border border-line bg-surface p-2.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="cj-micro">Item {index + 1}</span>
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={`Move item ${index + 1} up`}
            disabled={disabled || index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={`Move item ${index + 1} down`}
            disabled={disabled || index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted hover:bg-danger-soft hover:text-danger"
            aria-label={`Remove item ${index + 1}`}
            disabled={disabled}
            onClick={onRemove}
          >
            <Trash aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor={`nav-label-${index}`} className="text-[11px] text-muted">
            Label
          </Label>
          <Input
            id={`nav-label-${index}`}
            value={item.label}
            disabled={disabled}
            placeholder="For example: About us"
            onChange={(event) => onChange({ ...item, label: event.target.value })}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor={`nav-kind-${index}`} className="text-[11px] text-muted">
            Target
          </Label>
          <Select value={item.target.kind} onValueChange={(value) => setKind(value as NavTargetKind)} disabled={disabled}>
            <SelectTrigger id={`nav-kind-${index}`} className="h-8 w-full text-[12.5px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TARGET_KINDS.map((kind) => (
                <SelectItem key={kind.value} value={kind.value}>
                  {kind.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {item.target.kind === 'page' ? (
          <div className="flex flex-col gap-1">
            <Label htmlFor={`nav-page-${index}`} className="text-[11px] text-muted">
              Page
            </Label>
            <PageSelect
              id={`nav-page-${index}`}
              value={pageId}
              options={pageOptions}
              disabled={disabled}
              onChange={(value) => setPage('page', value)}
            />
          </div>
        ) : null}

        {item.target.kind === 'url' ? (
          <div className="flex flex-col gap-1">
            <Label htmlFor={`nav-url-${index}`} className="text-[11px] text-muted">
              URL
            </Label>
            <Input
              id={`nav-url-${index}`}
              value={item.target.url ?? ''}
              disabled={disabled}
              placeholder="https://example.com"
              onChange={(event) => updateTarget({ url: event.target.value })}
            />
          </div>
        ) : null}

        {item.target.kind === 'anchor' ? (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`nav-anchor-page-${index}`} className="text-[11px] text-muted">
                Page
              </Label>
              <PageSelect
                id={`nav-anchor-page-${index}`}
                value={pageId}
                options={pageOptions}
                disabled={disabled}
                onChange={(value) => setPage('anchor', value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`nav-anchor-${index}`} className="text-[11px] text-muted">
                Section
              </Label>
              <Select
                value={item.target.anchor === '' ? undefined : item.target.anchor}
                onValueChange={(value) => updateTarget({ anchor: value })}
                disabled={disabled || pageId === '' || anchors.length === 0}
              >
                <SelectTrigger id={`nav-anchor-${index}`} className="h-8 w-full text-[12.5px]">
                  <SelectValue
                    placeholder={
                      pageId === ''
                        ? 'Choose a page first'
                        : anchors.length === 0
                          ? 'No anchored headings on this page'
                          : 'Choose a section'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {anchors.map((anchor) => (
                    <SelectItem key={anchor.value} value={anchor.value}>
                      {anchor.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}

export interface NavFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  testId?: string
}

/** Visual ordered-item editor for a nav field. Never shows raw JSON. */
export function NavField({ id, value, onChange, disabled = false, invalid = false, describedBy, testId }: NavFieldProps) {
  const parsed = useMemo(() => parseItems(value), [value])
  const pages = useResourceOptionsQuery('pages', undefined, true)
  const pageOptions = pages.data ?? []

  const write = (items: ContentNavItem[]) => onChange(JSON.stringify(items, null, 2))

  const updateItem = (index: number, item: ContentNavItem) => {
    const next = parsed.items.map((entry, entryIndex) => (entryIndex === index ? item : entry))
    write(next)
  }

  const addItem = () => {
    const item: ContentNavItem = {
      id: createId(),
      label: '',
      target: { kind: 'page' },
    }
    write([...parsed.items, item])
  }

  return (
    <div
      id={id}
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      data-testid={testId ?? 'nav-field'}
      className={cn(
        'flex flex-col gap-2.5 rounded-md border border-line bg-surface p-2.5',
        invalid && 'border-danger ring-1 ring-danger/20',
      )}
    >
      {parsed.invalid ? (
        <Notice variant="error" title="Could not read the navigation data">
          The stored value is not a navigation list. Reset it to start again.
        </Notice>
      ) : null}

      {parsed.items.length === 0 && !parsed.invalid ? (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-muted">
          No navigation items yet. Add the first link below.
        </p>
      ) : null}

      {parsed.items.map((item, index) => (
        <NavItemEditor
          key={item.id}
          item={item}
          index={index}
          count={parsed.items.length}
          pageOptions={pageOptions}
          disabled={disabled}
          onChange={(next) => updateItem(index, next)}
          onRemove={() => write(parsed.items.filter((_entry, entryIndex) => entryIndex !== index))}
          onMove={(direction) => {
            const target = index + direction
            if (target < 0 || target >= parsed.items.length) return
            const next = [...parsed.items]
            const current = next[index]
            const swap = next[target]
            if (current === undefined || swap === undefined) return
            next[index] = swap
            next[target] = current
            write(next)
          }}
        />
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={addItem} data-testid="nav-add-item">
          <Plus aria-hidden="true" className="size-3.5" />
          Add item
        </Button>
        {parsed.invalid ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => write([])}>
            Reset navigation
          </Button>
        ) : null}
        <span className="text-[11px] text-muted">
          {parsed.items.length} {parsed.items.length === 1 ? 'item' : 'items'}
        </span>
      </div>
    </div>
  )
}
