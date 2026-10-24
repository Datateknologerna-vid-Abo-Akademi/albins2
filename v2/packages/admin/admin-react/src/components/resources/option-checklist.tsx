import type { FieldMeta, FieldOption } from '@albins/admin-contracts'
import { useMemo, useState } from 'react'
import { cn } from '../../lib/cn'
import { Badge } from '../ui/badge'
import { Checkbox } from '../ui/checkbox'
import { Input } from '../ui/input'

const PERMISSION_VALUE = /^[a-z0-9_-]+\.(\*|[a-z0-9_-]+)$/i

interface OptionGroup {
  key: string
  label?: string
  options: FieldOption[]
}

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (character) => character.toUpperCase())
}

function looksLikePermissions(options: readonly FieldOption[]): boolean {
  return (
    options.length > 1 &&
    options.every((option) => option.value === '*' || PERMISSION_VALUE.test(option.value))
  )
}

function groupOptions(options: readonly FieldOption[]): OptionGroup[] {
  if (!looksLikePermissions(options)) return [{ key: 'all', options: [...options] }]

  const groups = new Map<string, FieldOption[]>()
  for (const option of options) {
    const groupKey = option.value === '*' ? '__global__' : (option.value.split('.')[0] ?? 'other')
    const bucket = groups.get(groupKey) ?? []
    bucket.push(option)
    groups.set(groupKey, bucket)
  }

  return [...groups.entries()].map(([key, groupOptions]) => ({
    key,
    label: key === '__global__' ? 'Global' : humanize(key),
    options: groupOptions,
  }))
}

export interface OptionChecklistProps {
  id: string
  field: FieldMeta
  value: string[]
  onChange: (next: string[]) => void
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}

/**
 * Checkbox list for multi-value selects.
 *
 * Permission sets are grouped by resource, in the spirit of Django's group
 * admin: readable sections, per-group selected counts and an optional filter.
 * The raw values never appear as code, only the server's labels.
 */
export function OptionChecklist({
  id,
  field,
  value,
  onChange,
  invalid = false,
  describedBy,
  disabled = false,
}: OptionChecklistProps) {
  const [filter, setFilter] = useState('')
  const selected = useMemo(() => new Set(value), [value])
  const groups = useMemo(() => groupOptions(field.options ?? []), [field.options])
  const filteredGroups = useMemo(() => {
    const query = filter.trim().toLowerCase()
    if (query === '') return groups
    return groups
      .map((group) => ({
        ...group,
        options: group.options.filter(
          (option) =>
            option.label.toLowerCase().includes(query) ||
            option.value.toLowerCase().includes(query),
        ),
      }))
      .filter((group) => group.options.length > 0)
  }, [groups, filter])

  const toggle = (option: FieldOption, checked: boolean) => {
    if (checked) {
      if (selected.has(option.value)) return
      onChange([...value, option.value])
      return
    }
    onChange(value.filter((entry) => entry !== option.value))
  }

  const totalOptions = field.options?.length ?? 0

  return (
    <div
      id={id}
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={cn(
        'overflow-hidden rounded-md border border-line bg-surface',
        invalid && 'border-danger ring-1 ring-danger/20',
        disabled && 'opacity-70',
      )}
    >
      {totalOptions >= 8 ? (
        <div className="border-b border-line p-1.5">
          <Input
            type="search"
            value={filter}
            disabled={disabled}
            placeholder={`Filter ${field.label.toLowerCase()}`}
            aria-label={`Filter ${field.label.toLowerCase()}`}
            onChange={(event) => setFilter(event.target.value)}
            className="h-7 text-[12px]"
          />
        </div>
      ) : null}

      <div className="max-h-72 overflow-y-auto">
        {filteredGroups.length === 0 ? (
          <p className="px-3 py-3 text-[12px] text-muted">No options match that filter.</p>
        ) : (
          filteredGroups.map((group) => {
            const groupSelected = group.options.filter((option) => selected.has(option.value)).length
            return (
              <section key={group.key} className="border-b border-line last:border-b-0">
                {group.label !== undefined ? (
                  <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line/60 bg-surface/95 px-2.5 py-1 backdrop-blur">
                    <h4 className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                      {group.label}
                    </h4>
                    <span className="text-[10px] text-muted">
                      {groupSelected}/{group.options.length}
                    </span>
                  </header>
                ) : null}
                <div className="px-1.5 pb-1.5">
                  {group.options.map((option) => {
                    const checked = selected.has(option.value)
                    const wildcard = option.value === '*' || option.value.endsWith('.*')
                    return (
                      <label
                        key={option.value}
                        className="flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-[13px] text-ink transition-colors hover:bg-surface-2"
                      >
                        <Checkbox
                          checked={checked}
                          disabled={disabled}
                          data-testid={`option-${option.value}`}
                          onChange={(event) => toggle(option, event.target.checked)}
                        />
                        <span className="min-w-0 flex-1 truncate">{option.label}</span>
                        {wildcard ? (
                          <Badge variant="outline" className="shrink-0">
                            {option.value === '*' ? 'Global' : 'All'}
                          </Badge>
                        ) : null}
                      </label>
                    )
                  })}
                </div>
              </section>
            )
          })
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-2.5 py-1.5">
        <span className="text-[11px] text-muted">
          {selected.size} of {totalOptions} selected
        </span>
        {selected.size > 0 && !disabled ? (
          <button
            type="button"
            onClick={() => onChange([])}
            className="rounded-sm text-[11px] text-accent underline-offset-2 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Clear selection
          </button>
        ) : null}
      </div>
    </div>
  )
}
