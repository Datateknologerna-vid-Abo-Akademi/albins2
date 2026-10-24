import { ChevronRight } from 'lucide-react'
import { cn } from '../../lib/cn'
import { AdminLink } from './admin-link'

export interface BreadcrumbItem {
  label: string
  to?: string
  params?: Record<string, string>
}

export function Breadcrumbs({ items, className }: { items: readonly BreadcrumbItem[]; className?: string }) {
  if (items.length === 0) return null
  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex flex-wrap items-center gap-1 text-[12px] text-muted">
        {items.map((item, index) => {
          const isLast = index === items.length - 1
          return (
            <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1">
              {index > 0 ? (
                <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-line-strong" />
              ) : null}
              {item.to !== undefined && !isLast ? (
                <AdminLink
                  to={item.to}
                  params={item.params}
                  className="truncate rounded-sm transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {item.label}
                </AdminLink>
              ) : (
                <span className="truncate text-ink" aria-current={isLast ? 'page' : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
