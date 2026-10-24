import type { SessionUser } from '@albins/admin-contracts'
import { ChevronDown, LogOut, Menu } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLogoutMutation } from '../../hooks'
import { useAdminNavigate } from '../ui/admin-link'
import { Brand } from './sidebar'
import { LocaleSwitcher } from './locale-switcher'
import { ThemeToggle } from './theme-toggle'

function initialsFor(user: SessionUser): string {
  const source = user.name?.trim() ? user.name.trim() : user.email
  const parts = source.split(/\s+|@/).filter((part) => part !== '')
  const letters = parts.slice(0, 2).map((part) => part.charAt(0))
  return letters.join('').toUpperCase() || 'A'
}

function UserMenu({ user }: { user: SessionUser }) {
  const logout = useLogoutMutation()
  const navigate = useAdminNavigate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const menuId = useId()
  const displayName = user.name?.trim() ? user.name.trim() : user.email
  const roleLabel = user.isSuperuser
    ? 'Superuser'
    : user.roles.length > 0
      ? user.roles.join(', ')
      : 'No roles'

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return

    const menu = menuRef.current
    const items = menu
      ? [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(
          (element) => element.offsetParent !== null,
        )
      : []
    items[0]?.focus()

    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current !== null && containerRef.current.contains(event.target as Node)) return
      close(false)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(true)
        return
      }
      if (event.key === 'Tab') {
        close(false)
        return
      }
      if (items.length === 0) return
      const current = items.indexOf(document.activeElement as HTMLElement)
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        items[(current + 1) % items.length]?.focus()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        items[(current - 1 + items.length) % items.length]?.focus()
      } else if (event.key === 'Home') {
        event.preventDefault()
        items[0]?.focus()
      } else if (event.key === 'End') {
        event.preventDefault()
        items[items.length - 1]?.focus()
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, close])

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid="user-menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${displayName}`}
        onClick={() => setOpen((current) => !current)}
        className="flex max-w-56 items-center gap-2 rounded-md px-1 py-1 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line bg-primary-soft text-[10.5px] font-semibold uppercase tracking-wide text-accent"
        >
          {initialsFor(user)}
        </span>
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-40 truncate text-[12.5px] font-medium leading-tight text-ink">
            {displayName}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-md border border-line bg-surface p-1 shadow-pop"
        >
          <div className="px-2 py-1.5">
            <p className="cj-micro">{roleLabel}</p>
            <p className="mt-0.5 truncate text-[12px] text-muted">{user.email}</p>
          </div>
          <div role="separator" className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            data-testid="logout"
            disabled={logout.isPending}
            onClick={() => {
              setOpen(false)
              logout.mutate(undefined, { onSuccess: () => navigate('/login') })
            }}
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-[13px] text-ink transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LogOut aria-hidden="true" className="size-3.5" />
            {logout.isPending ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      ) : null}
    </div>
  )
}

export interface TopbarProps {
  user: SessionUser
  onOpenMobileNav: () => void
  onPrefetchMobileNav?: () => void
}

export function Topbar({ user, onOpenMobileNav, onPrefetchMobileNav }: TopbarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobileNav}
          onPointerEnter={onPrefetchMobileNav}
          onFocus={onPrefetchMobileNav}
          aria-label="Open navigation"
          className="inline-flex size-8 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:hidden"
        >
          <Menu aria-hidden="true" className="size-4" />
        </button>
        <span className="lg:hidden">
          <Brand compact />
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <LocaleSwitcher />
        <ThemeToggle />
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />
        <UserMenu user={user} />
      </div>
    </header>
  )
}
