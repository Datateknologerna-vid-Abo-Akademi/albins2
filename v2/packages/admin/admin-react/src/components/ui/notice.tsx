import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { cn } from '../../lib/cn'

export type NoticeVariant = 'info' | 'success' | 'warning' | 'error'

const icons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
} as const

export interface NoticeProps {
  variant?: NoticeVariant
  title?: string
  children?: ReactNode
  className?: string
  testId?: string
}

/** Inline message block for page level errors and empty guidance. */
export function Notice({ variant = 'info', title, children, className, testId }: NoticeProps) {
  const Icon = icons[variant]
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      data-testid={testId}
      className={cn(
        'flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-[13px] leading-relaxed',
        variant === 'error' && 'border-danger/30 bg-danger-soft text-ink',
        variant === 'info' && 'border-primary/25 bg-primary-soft text-ink',
        variant === 'success' && 'border-primary/25 bg-primary-soft text-ink',
        variant === 'warning' &&
          'border-warning/35 bg-[color-mix(in_oklab,var(--cj-warning)_12%,var(--cj-surface))] text-ink',
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-4 shrink-0',
          variant === 'error' && 'text-danger',
          variant === 'warning' && 'text-warning',
          (variant === 'info' || variant === 'success') && 'text-accent',
        )}
      />
      <div className="min-w-0">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? <div className="text-[12.5px] text-ink/85">{children}</div> : null}
      </div>
    </div>
  )
}
