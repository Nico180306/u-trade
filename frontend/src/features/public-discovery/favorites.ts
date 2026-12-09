import { useCallback, useSyncExternalStore } from 'react'

/*
 * Ventas guardadas (favoritos) SOLO en este dispositivo, acotadas por userId (o invitado).
 * TODO(favoritos): no existe endpoint en el backend. Cuando el equipo apruebe uno
 * (p. ej. POST/DELETE /api/v1/favorites/), reemplazar este store por una mutación de
 * TanStack Query. Aquí solo se guardan IDs públicos de ventas: nunca sesiones ni tokens.
 */
export const FAVORITES_STORAGE_PREFIX = 'utrade:saved-sales:'
export const GUEST_FAVORITES_SCOPE = 'guest'
const LEGACY_STORAGE_KEY = 'utrade:saved-sales'

const listeners = new Set<() => void>()
const cacheByKey = new Map<string, ReadonlySet<string>>()

export function favoritesStorageKey(userId?: string | null): string {
  const scope = userId && userId.trim().length > 0 ? userId : GUEST_FAVORITES_SCOPE
  return `${FAVORITES_STORAGE_PREFIX}${scope}`
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null
    }
    return window.localStorage
  } catch {
    return null
  }
}

function emit() {
  listeners.forEach((listener) => listener())
}

function readIds(storageKey: string): ReadonlySet<string> {
  const cached = cacheByKey.get(storageKey)
  if (cached) return cached

  let ids = new Set<string>()
  const storage = getStorage()
  if (storage) {
    try {
      const parsed: unknown = JSON.parse(storage.getItem(storageKey) ?? '[]')
      ids = new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [])
    } catch {
      ids = new Set()
    }
  }
  cacheByKey.set(storageKey, ids)
  return ids
}

function writeIds(storageKey: string, ids: Set<string>) {
  cacheByKey.set(storageKey, ids)
  const storage = getStorage()
  if (storage) {
    try {
      if (ids.size === 0) {
        storage.removeItem(storageKey)
      } else {
        storage.setItem(storageKey, JSON.stringify([...ids]))
      }
    } catch {
      // Sin almacenamiento (modo privado): el favorito dura mientras la pestaña esté abierta.
    }
  }
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  function handleStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith(FAVORITES_STORAGE_PREFIX) || event.key === LEGACY_STORAGE_KEY) {
      cacheByKey.clear()
      emit()
    }
  }
  window.addEventListener('storage', handleStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', handleStorage)
  }
}

/**
 * Limpia los favoritos almacenados en localStorage y en memoria.
 * Si se indica `userId`, limpia únicamente la clave de esa cuenta; si se omite, limpia todas las claves.
 */
export function clearFavorites(userId?: string): void {
  const storage = getStorage()
  if (userId) {
    const key = favoritesStorageKey(userId)
    cacheByKey.delete(key)
    try {
      storage?.removeItem(key)
    } catch {
      // Ignorar errores de almacenamiento.
    }
    emit()
    return
  }

  cacheByKey.clear()
  if (storage) {
    try {
      const keysToRemove: string[] = []
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        if (key && (key.startsWith(FAVORITES_STORAGE_PREFIX) || key === LEGACY_STORAGE_KEY)) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach((key) => storage.removeItem(key))
    } catch {
      // Ignorar errores de almacenamiento.
    }
  }
  emit()
}

/** Limpia todas las claves de favoritos pertenecientes a usuarios autenticados (y la clave heredada), preservando invitado. */
export function clearAuthenticatedFavorites(): void {
  const guestKey = favoritesStorageKey(null)
  for (const key of [...cacheByKey.keys()]) {
    if (key !== guestKey) {
      cacheByKey.delete(key)
    }
  }

  const storage = getStorage()
  if (storage) {
    try {
      const keysToRemove: string[] = []
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        if (
          key &&
          ((key.startsWith(FAVORITES_STORAGE_PREFIX) && key !== guestKey) || key === LEGACY_STORAGE_KEY)
        ) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach((key) => storage.removeItem(key))
    } catch {
      // Ignorar errores de almacenamiento.
    }
  }
  emit()
}

export function useSavedSale(saleId: string, userId?: string | null): [boolean, () => void] {
  const storageKey = favoritesStorageKey(userId)
  const isSaved = useSyncExternalStore(
    subscribe,
    () => readIds(storageKey).has(saleId),
    () => false,
  )

  const toggle = useCallback(() => {
    const next = new Set(readIds(storageKey))
    if (next.has(saleId)) {
      next.delete(saleId)
    } else {
      next.add(saleId)
    }
    writeIds(storageKey, next)
  }, [saleId, storageKey])

  return [isSaved, toggle]
}
