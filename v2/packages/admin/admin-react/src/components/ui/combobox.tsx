import { Check, ChevronsUpDown, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { cn } from '../../lib/cn'
import { inputClasses } from './input'

export interface ComboboxOption {
  value: string
  label: string
}

export interface ComboboxProps {
  id: string
  options: readonly ComboboxOption[]
  /** Selected values. Single mode uses zero or one entry. */
  values: readonly string[]
  onChange: (values: string[]) => void
  /** Notify the parent so it can fetch a filtered option list. */
  onSearchChange?: (search: string) => void
  multiple?: boolean
  placeholder?: string
  searchPlaceholder?: string
  loading?: boolean
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  className?: string
  testId?: string
  ariaLabel?: string
}

/**
 * Searchable select/combobox for relation fields.
 *
 * Vendor implementation: no popover dependency, full keyboard support
 * (Arrow keys, Enter, Escape, Backspace to remove a chip), aria-activedescendant
 * and click-outside handling. Options can arrive asynchronously.
 */
export function Combobox({
  id,
  options,
  values,
  onChange,
  onSearchChange,
  multiple = false,
  placeholder = 'Select an option',
  searchPlaceholder = 'Search options',
  loading = false,
  disabled = false,
  invalid = false,
  describedBy,
  className,
  testId,
  ariaLabel,
}: ComboboxProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const listId = useId()
  const labelCache = useRef<Map<string, string>>(new Map())

  useEffect(() => {
    for (const option of options) labelCache.current.set(option.value, option.label)
  }, [options])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const container = containerRef.current
      if (container !== null && !container.contains(event.target as Node)) {
        setOpen(false)
        setQuery('')
        onSearchChange?.('')
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, onSearchChange])

  useEffect(() => {
    if (activeIndex > options.length - 1) {
      setActiveIndex(options.length === 0 ? 0 : options.length - 1)
    }
  }, [activeIndex, options.length])

  const selectedOptions = useMemo(
    () =>
      values.map((value) => {
        const found = options.find((option) => option.value === value)
        return { value, label: found?.label ?? labelCache.current.get(value) ?? value }
      }),
    [options, values],
  )

  const isSelected = (value: string): boolean => values.includes(value)

  const openList = () => {
    if (disabled) return
    setOpen(true)
    setQuery('')
    setActiveIndex(0)
    onSearchChange?.('')
  }

  const closeList = () => {
    setOpen(false)
    setQuery('')
    onSearchChange?.('')
  }

  const toggleList = () => {
    if (open) closeList()
    else openList()
  }

  const selectOption = (option: ComboboxOption) => {
    if (multiple) {
      if (isSelected(option.value)) onChange(values.filter((value) => value !== option.value))
      else onChange([...values, option.value])
      setQuery('')
      onSearchChange?.('')
      return
    }
    onChange([option.value])
    closeList()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) {
        openList()
        return
      }
      setActiveIndex((index) => Math.min(index + 1, Math.max(options.length - 1, 0)))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
      return
    }
    if (event.key === 'Enter') {
      if (!open) return
      event.preventDefault()
      const option = options[activeIndex]
      if (option !== undefined) selectOption(option)
      return
    }
    if (event.key === 'Escape') {
      if (!open) return
      event.preventDefault()
      closeList()
      return
    }
    if (event.key === 'Backspace' && multiple && query === '' && values.length > 0) {
      event.preventDefault()
      onChange(values.slice(0, -1))
      return
    }
    if (event.key === 'Tab') {
      if (open) closeList()
    }
  }

  const optionList = (
    <div
      id={listId}
      role="listbox"
      aria-multiselectable={multiple ? true : undefined}
      aria-label={searchPlaceholder}
      className="max-h-52 overflow-y-auto p-1"
    >
      {loading ? (
        <p className="px-2 py-3 text-[12px] text-muted">Loading options...</p>
      ) : null}
      {!loading && options.length === 0 ? (
        <p className="px-2 py-3 text-[12px] text-muted">No matching options.</p>
      ) : null}
      {options.map((option, index) => {
        const selected = isSelected(option.value)
        return (
          <div
            key={option.value}
            id={`${listId}-option-${index}`}
            role="option"
            aria-selected={selected}
            onMouseDown={(event) => {
              event.preventDefault()
              selectOption(option)
            }}
            onMouseEnter={() => setActiveIndex(index)}
            className={cn(
              'flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-[13px]',
              index === activeIndex && 'bg-surface-2',
              selected ? 'text-accent' : 'text-ink',
            )}
          >
            <span className="truncate">{option.label}</span>
            {selected ? <Check aria-hidden="true" className="size-3.5 shrink-0" /> : null}
          </div>
        )
      })}
    </div>
  )

  const activeDescendant =
    open && options.length > 0 ? `${listId}-option-${activeIndex}` : undefined

  if (!multiple) {
    const selected = selectedOptions[0]
    return (
      <div ref={containerRef} className={cn('relative', className)}>
        <button
          type="button"
          id={id}
          data-testid={testId}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onClick={toggleList}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              if (!open) openList()
            }
            if (event.key === 'Escape' && open) {
              event.preventDefault()
              closeList()
            }
          }}
          className={cn(
            inputClasses,
            'flex items-center justify-between gap-2 pr-14 text-left',
            invalid && 'border-danger ring-1 ring-danger/20',
          )}
        >
          <span className={cn('truncate', selected === undefined && 'text-muted/70')}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
        </button>
        {selected !== undefined && !disabled ? (
          <button
            type="button"
            aria-label="Clear selection"
            onClick={() => onChange([])}
            className="absolute right-7 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        ) : null}
        {open ? (
          <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-md border border-line bg-surface shadow-pop">
            <input
              type="text"
              autoFocus
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeDescendant}
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setActiveIndex(0)
                onSearchChange?.(event.target.value)
              }}
              onKeyDown={handleKeyDown}
              className="h-8 w-[calc(100%-0.5rem)] mx-1 my-1 rounded-sm border border-line bg-surface-2 px-2 text-[13px] text-ink outline-none placeholder:text-muted/70 focus-visible:border-primary"
            />
            {optionList}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div
        className={cn(
          'flex min-h-8 w-full flex-wrap items-center gap-1 rounded-md border border-line bg-surface py-1 pl-1.5 pr-1 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20',
          invalid && 'border-danger ring-1 ring-danger/20',
          disabled && 'cursor-not-allowed bg-surface-2',
        )}
      >
        {selectedOptions.map((option) => (
          <span
            key={option.value}
            className="inline-flex max-w-full items-center gap-1 rounded-sm border border-line bg-surface-2 py-0.5 pl-1.5 pr-0.5 text-[12px] text-ink"
          >
            <span className="truncate">{option.label}</span>
            <button
              type="button"
              aria-label={`Remove ${option.label}`}
              disabled={disabled}
              onClick={() => onChange(values.filter((value) => value !== option.value))}
              className="inline-flex size-4 items-center justify-center rounded-sm text-muted transition-colors hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X aria-hidden="true" className="size-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          data-testid={testId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendant}
          aria-label={ariaLabel}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          autoComplete="off"
          placeholder={values.length === 0 ? placeholder : 'Add another'}
          value={query}
          onFocus={() => {
            if (!open) openList()
          }}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            const next = event.target.value
            setQuery(next)
            setActiveIndex(0)
            if (!open) setOpen(true)
            onSearchChange?.(next)
          }}
          className="h-6 min-w-24 flex-1 border-0 bg-transparent px-1 text-[13px] text-ink outline-none placeholder:text-muted/70"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={open ? 'Close options' : 'Open options'}
          onClick={toggleList}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ChevronsUpDown aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      <p className="mt-1 text-[11px] text-muted">Search and press Enter to add.</p>
      {open ? (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-md border border-line bg-surface shadow-pop">
          {optionList}
        </div>
      ) : null}
    </div>
  )
}
