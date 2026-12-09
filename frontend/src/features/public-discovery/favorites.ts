import { useCallback, useSyncExternalStore } from 'react'

/*
 * Ventas guardadas (favoritos) SOLO en este dispositivo.
 * TODO(favoritos): no existe endpoint en el backend. Cuando el equipo apruebe uno
 * (p. ej. POST/DELETE /api/v1/favorites/), reemplazar este store por una mutación de
 * TanStack Query. Aquí solo se guardan IDs públicos de ventas: nunca sesiones ni tokens.
 */
const STORAGE_KEY = 'utrade:saved-sales'
const listeners = new Set<() => void>()
let cachedIds: ReadonlySet<string> | null = null

function readIds(): ReadonlySet<string> {
  if (cachedIds) return cachedIds
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    cachedIds = new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    cachedIds = new Set()
  }
  return cachedIds
}

function writeIds(ids: Set<string>) {
  cachedIds = ids
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]))
  } catch {
    // Sin almacenamiento (modo privado): el favorito dura mientras la pestaña esté abierta.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSavedSale(saleId: string): [boolean, () => void] {
  const isSaved = useSyncExternalStore(
    subscribe,
    () => readIds().has(saleId),
    () => false,
  )

  const toggle = useCallback(() => {
    const next = new Set(readIds())
    if (next.has(saleId)) {
      next.delete(saleId)
    } else {
      next.add(saleId)
    }
    writeIds(next)
  }, [saleId])

  return [isSaved, toggle]
}
