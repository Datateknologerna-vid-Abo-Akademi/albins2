import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export type ToastVariant = 'success' | 'error' | 'info'

export interface ToastInput {
  title: string
  description?: string
  variant?: ToastVariant
  /** Milliseconds before auto dismiss; 0 keeps the toast until dismissed. */
  duration?: number
}

interface ToastItem extends ToastInput {
  id: number
}

interface ToastContextValue {
  toast: (input: ToastInput) => void
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (context === null) throw new Error('useToast must be used inside <ToastProvider>.')
  return context
}

const variantIcon = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
} as const

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const duration = item.duration ?? (item.variant === 'error' ? 6500 : 4200)
    if (duration <= 0) return
    const timer = setTimeout(() => onDismiss(item.id), duration)
    return () => clearTimeout(timer)
  }, [item.id, item.duration, item.variant, onDismiss])

  const variant = item.variant ?? 'info'
  const Icon = variantIcon[variant]

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      data-testid="toast"
      className="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5 text-[13px] shadow-pop"
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-4 shrink-0',
          variant === 'error' && 'text-danger',
          variant === 'success' && 'text-accent',
          variant === 'info' && 'text-muted',
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{item.title}</p>
        {item.description ? (
          <p className="mt-0.5 whitespace-pre-line break-words text-[12.5px] leading-relaxed text-muted">
            {item.description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
        className="-mr-1 -mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  )
}

/** Minimal toast provider, no extra dependency: one live region, auto dismiss. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const counter = useRef(0)

  const dismiss = useCallback((id: number) => {
    setItems((previous) => previous.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback((input: ToastInput) => {
    counter.current += 1
    const item: ToastItem = { ...input, id: counter.current }
    setItems((previous) => [...previous.slice(-3), item])
  }, [])

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        data-testid="toast-region"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}
