import { createContext, useContext } from 'react'
import type { AdminApi } from './api/client'

export interface AdminRuntime {
  api: AdminApi
}

export const AdminContext = createContext<AdminRuntime | null>(null)

/** Access the API client and renderer runtime. Throws outside AdminProvider. */
export function useAdminRuntime(): AdminRuntime {
  const runtime = useContext(AdminContext)
  if (runtime === null) {
    throw new Error('Admin components must be rendered inside <AdminProvider>.')
  }
  return runtime
}

export function useAdminApi(): AdminApi {
  return useAdminRuntime().api
}
