import { THEME_STORAGE_KEY, isThemeName, type ThemeName } from '@albins/admin-theme'
import { useCallback, useEffect, useState } from 'react'

function readDocumentTheme(): ThemeName {
  if (typeof document === 'undefined') return 'light'
  const explicit = document.documentElement.getAttribute('data-theme')
  if (isThemeName(explicit)) return explicit
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

export interface ThemeController {
  theme: ThemeName
  setTheme: (theme: ThemeName) => void
  toggleTheme: () => void
}

/**
 * Runtime theme control. The initial palette is applied by the inline script in
 * index.html before first paint; this hook only changes it afterwards.
 */
export function useTheme(): ThemeController {
  const [theme, setThemeState] = useState<ThemeName>(readDocumentTheme)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY || !isThemeName(event.newValue)) return
      document.documentElement.setAttribute('data-theme', event.newValue)
      setThemeState(event.newValue)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setTheme = useCallback((next: ThemeName) => {
    document.documentElement.setAttribute('data-theme', next)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Storage can be unavailable in private modes; the in-memory theme still applies.
    }
    setThemeState(next)
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(readDocumentTheme() === 'dark' ? 'light' : 'dark')
  }, [setTheme])

  return { theme, setTheme, toggleTheme }
}
