import type { AdminMeta, SessionUser } from '@albins/admin-contracts'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useAdminApi } from '../../admin-context'
import { queryKeys } from '../../api/keys'
import { useMetaQuery, useSessionQuery } from '../../hooks'
import {
  AdminLocaleContext,
  LOCALE_STORAGE_KEY,
  type AdminLocaleRuntime,
} from '../../locale-context'
import { useAdminNavigate, usePathname } from '../ui/admin-link'
import { FullPageError, FullPageLoading } from './page-loading'
import { MobileNav } from './mobile-nav'
import { SidebarContent } from './sidebar'
import { Topbar } from './topbar'

export interface AdminAppShellProps {
  children: ReactNode
}

function readStoredLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY)
  } catch {
    return null
  }
}

function storeLocale(code: string): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, code)
  } catch {
    // Storage can be unavailable; the in-memory locale still applies.
  }
}

/**
 * Responsive admin shell: sidebar on wide screens, focus-trapped drawer on
 * small ones. Renders only after the meta endpoint answers, because nav labels
 * and permissions come from it.
 *
 * The drawer is a lazy chunk. Radix Dialog is a large dependency and only a
 * mobile user opening the menu needs it, so it stays out of the initial graph.
 */
export function AdminAppShell({ children }: AdminAppShellProps) {
  const metaQuery = useMetaQuery()
  const sessionQuery = useSessionQuery()

  if (metaQuery.isPending) return <FullPageLoading />
  if (metaQuery.isError) {
    return (
      <FullPageError
        error={metaQuery.error}
        onRetry={() => {
          void metaQuery.refetch()
        }}
      />
    )
  }

  const meta = metaQuery.data
  const user = sessionQuery.data?.user ?? meta.user
  return (
    <AdminShell meta={meta} user={user}>
      {children}
    </AdminShell>
  )
}

function AdminShell({
  meta,
  user,
  children,
}: {
  meta: AdminMeta
  user: SessionUser
  children: ReactNode
}) {
  const api = useAdminApi()
  const queryClient = useQueryClient()
  const navigate = useAdminNavigate()
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [formDirty, setFormDirty] = useState(false)

  const [activeLocale, setActiveLocale] = useState(() => {
    const stored = readStoredLocale()
    const initial =
      stored !== null && meta.locales.some((locale) => locale.code === stored)
        ? stored
        : meta.defaultLocale
    // The initial meta request may have used another locale (for example when a
    // stored locale was unavailable); make the next content request explicit.
    if (api.getLocale() !== initial) api.setLocale(initial)
    return initial
  })

  const initialised = useRef(false)

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    if (initialised.current) return
    initialised.current = true
    const stored = readStoredLocale()
    const fallback =
      stored !== null && meta.locales.some((locale) => locale.code === stored)
        ? stored
        : meta.defaultLocale
    if (fallback !== activeLocale) {
      api.setLocale(fallback)
      setActiveLocale(fallback)
      void queryClient.invalidateQueries({ queryKey: queryKeys.meta() })
      void queryClient.resetQueries({ queryKey: queryKeys.resources() })
      return
    }
    if (stored !== activeLocale) storeLocale(activeLocale)
  }, [activeLocale, api, meta.defaultLocale, meta.locales, queryClient])

  const changeLocale = useCallback(
    (code: string) => {
      if (formDirty) return
      if (code === activeLocale) return
      if (!meta.locales.some((locale) => locale.code === code)) return

      api.setLocale(code)
      storeLocale(code)
      setActiveLocale(code)

      // Resource screens are content scoped. Reset cached pages so an old
      // locale's rows never linger under the new badge (lists use keepPreviousData).
      void queryClient.resetQueries({ queryKey: queryKeys.resources() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.meta() })

      // A localized detail or create screen addresses a row in one locale.
      // Keep the resource context, but go back to its list in the new locale.
      const segments = pathname.split('/').filter((segment) => segment !== '')
      if (segments[0] === 'r' && segments[1] !== undefined && segments.length > 2) {
        const resource = meta.resources.find((entry) => entry.name === segments[1])
        if (resource?.localized === true) {
          navigate('/r/$resource', { resource: resource.name })
        }
      }
    },
    [activeLocale, api, formDirty, meta.locales, meta.resources, navigate, pathname, queryClient],
  )

  const localeRuntime: AdminLocaleRuntime = {
    activeLocale,
    locales: meta.locales,
    defaultLocale: meta.defaultLocale,
    formDirty,
    setFormDirty,
    changeLocale,
  }

  return (
    <AdminLocaleContext.Provider value={localeRuntime}>
      <div className="min-h-dvh bg-canvas">
        <a
          href="#admin-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-md focus:border focus:border-line focus:bg-surface focus:px-3 focus:py-2 focus:text-[13px] focus:text-ink focus:shadow-pop"
        >
          Skip to content
        </a>

        <div className="lg:grid lg:min-h-dvh lg:grid-cols-[232px_minmax(0,1fr)]">
          <aside className="hidden border-r border-line bg-canvas lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
            <SidebarContent meta={meta} pathname={pathname} />
          </aside>

          <div className="flex min-h-dvh min-w-0 flex-col">
            <Topbar user={user} onOpenMobileNav={() => setMobileOpen(true)} />
            <main id="admin-main" className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
              <div className="mx-auto w-full max-w-6xl">{children}</div>
            </main>
          </div>
        </div>

        <MobileNav
          open={mobileOpen}
          onOpenChange={setMobileOpen}
          meta={meta}
          pathname={pathname}
        />
      </div>
    </AdminLocaleContext.Provider>
  )
}
