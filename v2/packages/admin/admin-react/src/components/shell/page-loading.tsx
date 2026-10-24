import { Button } from '../ui/button'
import { errorMessage } from '../../lib/errors'
import { Brand } from './sidebar'

export function PageLoading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-56 flex-col items-center justify-center gap-3">
      <span className="cj-spinner size-5 text-primary" aria-hidden="true" />
      <p className="text-[13px] text-muted">{label}</p>
    </div>
  )
}


/**
 * A content-area skeleton shaped like a resource page. Route switching uses it
 * instead of a centred spinner so the header, card and table do not jump or
 * leave the previous panel visible while the next route chunk loads.
 */
export function PageSkeleton({ label = 'Loading' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-2">
        <div aria-hidden="true" className="h-3 w-36 animate-pulse rounded-sm bg-surface-2" />
        <div aria-hidden="true" className="h-7 w-56 animate-pulse rounded-sm bg-surface-2" />
      </div>
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div aria-hidden="true" className="h-8 w-64 animate-pulse rounded-sm bg-surface-2" />
          <div aria-hidden="true" className="h-8 w-24 animate-pulse rounded-sm bg-surface-2" />
        </div>
        <div className="flex flex-col divide-y divide-line">
          {Array.from({ length: 7 }).map((_value, index) => (
            <div key={index} className="flex items-center gap-6 px-4 py-3">
              <div aria-hidden="true" className="h-3.5 w-40 animate-pulse rounded-sm bg-surface-2" />
              <div aria-hidden="true" className="h-3.5 w-24 animate-pulse rounded-sm bg-surface-2" />
              <div aria-hidden="true" className="hidden h-3.5 w-24 animate-pulse rounded-sm bg-surface-2 sm:block" />
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function FullPageLoading({ label = 'Loading the admin' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas px-6">
      <Brand />
      <div role="status" aria-live="polite" className="flex items-center gap-2 text-[12.5px] text-muted">
        <span className="cj-spinner size-4 text-primary" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  )
}

export interface FullPageErrorProps {
  error: unknown
  onRetry?: () => void
  title?: string
}

export function FullPageError({ error, onRetry, title = 'The admin could not load' }: FullPageErrorProps) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas px-6 text-center">
      <Brand />
      <div className="max-w-md">
        <h1 className="text-[18px] font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{errorMessage(error)}</p>
      </div>
      {onRetry !== undefined ? (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}
