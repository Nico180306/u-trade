export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

/** Preferencia de dispositivo (sin PII): no se elimina al cerrar sesión ni ante 401. */
export const THEME_STORAGE_KEY = 'utrade:theme'

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#105540',
  dark: '#0e1412',
}

export const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

export function parseThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw
  }
  return 'system'
}

export function readThemePreference(): ThemePreference {
  if (typeof window === 'undefined') {
    return 'system'
  }
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return 'system'
  }
}

export function writeThemePreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // Modo privado restrictivo o cuota excedida: el tema sigue aplicando en memoria.
  }
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light'
  }
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? 'dark' : 'light'
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme,
): ResolvedTheme {
  return preference === 'system' ? systemTheme : preference
}

export function applyThemeToDocument(
  preference: ThemePreference,
  resolvedTheme: ResolvedTheme,
): void {
  if (typeof document === 'undefined') {
    return
  }
  const isDark = resolvedTheme === 'dark'
  const root = document.documentElement

  root.classList.toggle('dark', isDark)
  root.style.colorScheme = resolvedTheme

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]')
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', preference === 'system' ? 'light dark' : preference)
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]')
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', THEME_COLORS[resolvedTheme])
  }
}
