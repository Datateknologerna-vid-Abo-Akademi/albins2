import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { AdminContext, type AdminRuntime } from './admin-context'
import type { AdminApi } from './api/client'
import { ToastProvider } from './components/ui/toast'

export interface AdminProviderProps {
  /** Typed client created with createAdminApi. */
  api: AdminApi
  /** The app owns the client so route loaders can share it. */
  queryClient: QueryClient
  children: ReactNode
}

/** Provides the API client, query cache and toast surface to the renderer. */
export function AdminProvider({ api, queryClient, children }: AdminProviderProps) {
  const runtime = useMemo<AdminRuntime>(() => ({ api }), [api])
  return (
    <QueryClientProvider client={queryClient}>
      <AdminContext.Provider value={runtime}>
        <ToastProvider>{children}</ToastProvider>
      </AdminContext.Provider>
    </QueryClientProvider>
  )
}
