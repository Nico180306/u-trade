import { useSyncExternalStore } from 'react'

/**
 * Vista previa optimista en memoria de la foto de perfil mientras se sube o elimina.
 * La fuente de verdad es `user.avatar_url` del backend (React Query `/auth/me/` + `sessionCache`).
 * Nunca persiste fotos en `localStorage`.
 */
const LEGACY_PROFILE_PHOTO_PREFIX = 'utrade:profile-photo:'
const listeners = new Set<() => void>()
const optimistic = new Map<string, string | null>()

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Elimina claves residuales antiguas `utrade:profile-photo:*` si quedaron en `localStorage`. */
export function purgeLegacyProfilePhotoStorage(): void {
  if (typeof window === 'undefined') return
  try {
    const keysToRemove: string[] = []
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (key && key.startsWith(LEGACY_PROFILE_PHOTO_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key))
  } catch {
    // Sin almacenamiento disponible.
  }
}

// Limpieza pasiva de cualquier clave heredada al cargar el módulo.
purgeLegacyProfilePhotoStorage()

/** Muestra una vista previa optimista en perfil y cabecera (solo en memoria). */
export function showProfilePhoto(userId: string, url: string | null): void {
  optimistic.set(userId, url)
  emit()
}

/** Retira la vista previa optimista para volver a leer `user.avatar_url` del backend. */
export function clearProfilePhotoPreview(userId: string): void {
  if (optimistic.delete(userId)) {
    emit()
  }
}

/** Limpia vistas previas en memoria y cualquier clave legacy residual en `localStorage`. */
export function clearProfilePhotos(userId?: string): void {
  purgeLegacyProfilePhotoStorage()
  if (userId) {
    if (optimistic.delete(userId)) {
      emit()
    }
    return
  }
  if (optimistic.size > 0) {
    optimistic.clear()
    emit()
  }
}

/** Devuelve la vista previa optimista si existe; de lo contrario, `serverAvatarUrl` del backend. */
export function useProfilePhoto(
  userId: string | null | undefined,
  serverAvatarUrl?: string | null,
): string | null {
  // Primitivo (undefined | null | string) para mantener estabilidad referencial en useSyncExternalStore.
  const optimisticUrl = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => (userId && optimistic.has(userId) ? (optimistic.get(userId) ?? null) : undefined),
    () => undefined,
  )

  if (optimisticUrl !== undefined) {
    return optimisticUrl
  }
  const normalized = serverAvatarUrl?.trim()
  return normalized ? normalized : null
}
