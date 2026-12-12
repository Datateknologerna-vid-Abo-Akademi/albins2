import { createRoute, createRouter, lazyRouteComponent, RouterProvider } from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import { publicRoutes } from './public/routes'
import { rootRoute } from './root-route'

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  component: lazyRouteComponent(() => import('./admin/admin-page'), 'AdminPage'),
  pendingComponent: () => <main role="status">Loading editor...</main>,
})

const router = createRouter({ routeTree: rootRoute.addChildren([...publicRoutes, adminRoute]), scrollRestoration: true })
declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />)

// Admin pages deliberately use the network, including for the initial Access login.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !/^\/admin(?:\/|$)/.test(window.location.pathname)) {
  void navigator.serviceWorker.register('/service-worker.js').catch((error: unknown) => {
    console.warn('Offline app shell could not be installed', error)
  })
}
