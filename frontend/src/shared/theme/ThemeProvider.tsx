import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ThemeContext } from './ThemeContext'
import {
  applyThemeToDocument,
  DARK_MEDIA_QUERY,
  getSystemTheme,
  parseThemePreference,
  readThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  writeThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from './themeStorage'

export interface ThemeProviderProps {
  children: ReactNode
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readThemePreference())
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme())

  const resolvedTheme = resolveTheme(preference, systemTheme)

  useEffect(() => {
    applyThemeToDocument(preference, resolvedTheme)
  }, [preference, resolvedTheme])

  // Escucha cambios en tiempo real de prefers-color-scheme (ej. modo oscuro automático del OS).
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const mediaQuery = window.matchMedia(DARK_MEDIA_QUERY)
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light')
    }

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange)
      return () => mediaQuery.removeEventListener('change', handleChange)
    }

    mediaQuery.addListener(handleChange)
    return () => mediaQuery.removeListener(handleChange)
  }, [])

  // Sincroniza cambios de preferencia realizados en otras pestañas del mismo navegador.
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    function handleStorage(event: StorageEvent) {
      if (event.key !== null && event.key !== THEME_STORAGE_KEY) {
        return
      }
      setPreferenceState(
        event.key === null ? readThemePreference() : parseThemePreference(event.newValue),
      )
    }

    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const setPreference = useCallback(
    (next: ThemePreference) => {
      writeThemePreference(next)
      setPreferenceState(next)
      applyThemeToDocument(next, resolveTheme(next, getSystemTheme()))
    },
    [],
  )

  const value = useMemo(
    () => ({
      preference,
      resolvedTheme,
      systemTheme,
      setPreference,
    }),
    [preference, resolvedTheme, systemTheme, setPreference],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
