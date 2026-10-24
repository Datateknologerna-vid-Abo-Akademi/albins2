import {
  AdminAppShell,
  FullPageError,
  PageLoading,
  PageSkeleton,
  sessionQueryOptions,
  usePathname,
} from '@albins/admin-react'
import type { AdminApi } from '@albins/admin-react'
import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router'

export interface RouterContext {
  api: AdminApi
  queryClient: QueryClient
}

/** Flat URL search: `?page=2&q=ada&filter.status=published`. */
function parseSearch(search: string): Record<string, string> {
  const result: Record<string, string> = {}
  const params = new URLSearchParams(search)
  params.forEach((value, key) => {
    result[key] = value
  })
  return result
}

function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, String(value))
  }
  const encoded = params.toString()
  return encoded === '' ? '' : `?${encoded}`
}

const validateSearch = (search: Record<string, unknown>): Record<string, unknown> => search

function RootLayout() {
  const pathname = usePathname()
  if (pathname === '/login') return <Outlet />
  return (
    <AdminAppShell>
      <Outlet />
    </AdminAppShell>
  )
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions(context.api))
    const onLogin = location.pathname === '/login'
    if (session.user === null && !onLogin) throw redirect({ to: '/login' })
    if (session.user !== null && onLogin) throw redirect({ to: '/' })
    return { session }
  },
  errorComponent: ({ error }) => (
    <FullPageError error={error} onRetry={() => window.location.reload()} />
  ),
  notFoundComponent: lazyRouteComponent(() => import('@albins/admin-react/pages/not-found')),
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: lazyRouteComponent(() => import('@albins/admin-react/pages/login')),
  pendingComponent: PageLoading,
})

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: lazyRouteComponent(() => import('@albins/admin-react/pages/dashboard')),
  pendingComponent: PageSkeleton,
})

const resourceListRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/r/$resource',
  validateSearch,
  component: lazyRouteComponent(() => import('@albins/admin-react/pages/resource-list')),
  pendingComponent: PageSkeleton,
})

const resourceCreateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/r/$resource/new',
  component: lazyRouteComponent(() => import('@albins/admin-react/pages/resource-form')),
  pendingComponent: PageSkeleton,
})

const resourceEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/r/$resource/$id',
  component: lazyRouteComponent(() => import('@albins/admin-react/pages/resource-form')),
  pendingComponent: PageSkeleton,
})

export const routeTree = rootRoute.addChildren([
  loginRoute,
  dashboardRoute,
  resourceListRoute,
  resourceCreateRoute,
  resourceEditRoute,
])

/**
 * Code-based route tree. The admin is served at the root of its own hostname,
 * so the router base path is `/`.
 */
export function createAdminRouter(api: AdminApi, queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { api, queryClient },
    basepath: '/',
    defaultPreload: 'intent',
    // Show the destination panel skeleton immediately. The route chunks are
    // lazy, and keeping the previous panel visible while they load makes the
    // new sidebar/title look out of sync with the content.
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
    scrollRestoration: true,
    parseSearch,
    stringifySearch,
  })
}

export type AdminRouter = ReturnType<typeof createAdminRouter>

declare module '@tanstack/react-router' {
  interface Register {
    router: AdminRouter
  }
}
