import { cn } from '../../lib/cn'

export interface SwitchProps {
  id?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
  'aria-describedby'?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'data-testid'?: string
}

/** Accessible on/off control with role="switch". */
export function Switch({
  id,
  checked,
  onCheckedChange,
  disabled = false,
  className,
  'aria-describedby': describedBy,
  'aria-label': ariaLabel,
  'aria-labelledby': labelledBy,
  'data-testid': testId,
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      data-testid={testId}
      aria-label={ariaLabel}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'border-primary bg-primary' : 'border-line-strong bg-surface-2',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'block size-3.5 rounded-full bg-surface shadow-sm transition-transform',
          checked ? 'translate-x-[19px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  )
}
