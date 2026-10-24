import { registerContentWidgets } from '@albins/admin-content'
import { AdminProvider, ApiError, LOCALE_STORAGE_KEY, createAdminApi } from '@albins/admin-react'
import { QueryClient } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createAdminRouter } from './router'
import './styles.css'

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
          return failureCount < 2
        },
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  })
}

function readStoredLocale(): string | undefined {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY) ?? undefined
  } catch {
    return undefined
  }
}

async function bootstrap() {
  registerContentWidgets()
  const api = createAdminApi({
    basePath: '/api',
    locale: readStoredLocale() ?? 'en',
  })
  const queryClient = createQueryClient()
  const router = createAdminRouter(api, queryClient)

  api.setUnauthorizedHandler(() => {
    queryClient.clear()
    const navigate = router.navigate as unknown as (options: {
      to: string
      replace?: boolean
    }) => Promise<void>
    void navigate({ to: '/login', replace: true })
  })

  const container = document.getElementById('root')
  if (container === null) throw new Error('#root element not found')

  createRoot(container).render(
    <StrictMode>
      <AdminProvider api={api} queryClient={queryClient}>
        <RouterProvider router={router} />
      </AdminProvider>
    </StrictMode>,
  )
}

void bootstrap()
