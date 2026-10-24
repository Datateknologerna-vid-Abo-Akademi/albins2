import { Languages } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAdminLocale } from '../../locale-context'
import { cn } from '../../lib/cn'
import { Badge } from './badge'
import { Breadcrumbs, type BreadcrumbItem } from './breadcrumbs'

export interface PageHeaderProps {
  title: string
  description?: string
  actions?: ReactNode
  breadcrumbs?: readonly BreadcrumbItem[]
  className?: string
}

export function PageHeader({ title, description, actions, breadcrumbs, className }: PageHeaderProps) {
  const locale = useAdminLocale()
  const activeLocale =
    locale === null
      ? null
      : (locale.locales.find((entry) => entry.code === locale.activeLocale) ?? null)

  return (
    <header className={cn('flex flex-col gap-2.5', className)}>
      {breadcrumbs !== undefined && breadcrumbs.length > 0 ? <Breadcrumbs items={breadcrumbs} /> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-ink">{title}</h1>
            {locale !== null && locale.locales.length > 1 ? (
              <Badge
                variant="outline"
                data-testid="active-locale"
                title={`Content language: ${activeLocale?.label ?? locale.activeLocale}`}
                className="gap-1 font-normal normal-case tracking-normal"
              >
                <Languages aria-hidden="true" className="size-3" />
                Content: {activeLocale?.label ?? locale.activeLocale} ({locale.activeLocale})
              </Badge>
            ) : null}
          </div>
          {description !== undefined && description !== '' ? (
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">{description}</p>
          ) : null}
        </div>
        {actions !== undefined ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </header>
  )
}
