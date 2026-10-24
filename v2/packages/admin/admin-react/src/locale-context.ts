import type { LocaleMeta } from '@albins/admin-contracts'
import { createContext, useContext, useEffect } from 'react'

/** localStorage key for the editor's content language. */
export const LOCALE_STORAGE_KEY = 'albins-admin-locale'

export interface AdminLocaleRuntime {
  /** Active content locale code, for example "fi". */
  activeLocale: string
  locales: LocaleMeta[]
  defaultLocale: string
  /** True while a generated form has unsaved changes. */
  formDirty: boolean
  setFormDirty: (dirty: boolean) => void
  /** Switch content locale, refetch content queries and update storage. */
  changeLocale: (code: string) => void
}

export const AdminLocaleContext = createContext<AdminLocaleRuntime | null>(null)

export function useAdminLocale(): AdminLocaleRuntime | null {
  return useContext(AdminLocaleContext)
}

/**
 * Registers the current form's dirty state with the locale switcher. A locale
 * switch is blocked while a form is dirty so a page cannot be saved under a
 * language it was not edited in.
 */
export function useDirtyFormRegistration(dirty: boolean): void {
  const locale = useAdminLocale()
  const setFormDirty = locale?.setFormDirty

  useEffect(() => {
    if (!setFormDirty) return
    setFormDirty(dirty)
    return () => setFormDirty(false)
  }, [dirty, setFormDirty])
}
