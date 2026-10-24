import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
  testId?: string
}

export function EmptyState({ icon, title, description, action, className, testId }: EmptyStateProps) {
  return (
    <div
      data-testid={testId}
      className={cn(
        'flex flex-col items-center justify-center gap-2 px-6 py-14 text-center',
        className,
      )}
    >
      {icon ? (
        <div className="mb-1 flex size-9 items-center justify-center rounded-md border border-line bg-surface-2 text-muted" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
      {description ? <p className="max-w-sm text-[12.5px] leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
