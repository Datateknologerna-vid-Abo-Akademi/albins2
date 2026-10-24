import type { AdminMeta } from '@albins/admin-contracts'
import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Brand, SidebarContent } from './sidebar'

export interface MobileNavProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  meta: AdminMeta
  pathname: string
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Small focus-trapped navigation drawer for small screens.
 *
 * This is deliberately not the Radix Dialog primitive: Radix Dialog is a large
 * dependency that only the page-level confirmation dialogs need, and keeping it
 * out of the shell keeps the initial route JS smaller. The behaviour needed here
 * is small enough to implement directly: overlay, Escape, Tab loop, body scroll
 * lock, focus restore.
 */
export function MobileNav({ open, onOpenChange, meta, pathname }: MobileNavProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onOpenChange(false)
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (panel === null) return
      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => element.offsetParent !== null,
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (first === undefined || last === undefined) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      const panel = panelRef.current
      if (panel !== null && panel.contains(event.target as Node)) return
      onOpenChange(false)
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      document.body.style.overflow = previousOverflow
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus()
    }
  }, [open, onOpenChange])

  if (!open) return null

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-40 bg-[var(--cj-overlay)]"
        onClick={() => onOpenChange(false)}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Admin navigation"
        className="fixed left-0 top-0 z-50 flex h-dvh w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-pop focus:outline-none"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-4 pr-2">
          <Brand />
          <button
            ref={closeRef}
            type="button"
            autoFocus
            aria-label="Close navigation"
            onClick={() => onOpenChange(false)}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <SidebarContent
            meta={meta}
            pathname={pathname}
            onNavigate={() => onOpenChange(false)}
            hideBrand
          />
        </div>
      </div>
    </>
  )
}
