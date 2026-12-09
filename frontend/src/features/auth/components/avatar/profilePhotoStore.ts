import { useSyncExternalStore } from 'react'

/**
 * Estado compartido de la foto de perfil: la cabecera y el perfil leen de aquí y se actualizan
 * al mismo tiempo, sin recargar.
 *
 * TODO(backend): cuando UserMe incluya `avatar_url`, la foto vendrá de useCurrentUser() y este
 * store solo guardará la vista previa optimista mientras se sube. Ver profilePhotoApi.ts.
 */
const listeners = new Set<() => void>()
const memory = new Map<string, string | null>()

export const profilePhotoStorageKey = (userId: string) => `utrade:profile-photo:${userId}`

function readStored(userId: string): string | null {
  try {
    return window.localStorage.getItem(profilePhotoStorageKey(userId))
  } catch {
    return null
  }
}

function read(userId: string): string | null {
  if (!memory.has(userId)) memory.set(userId, readStored(userId))
  return memory.get(userId) ?? null
}

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Otra pestaña cambió la foto: se vuelve a leer del almacenamiento.
  function handleStorage(event: StorageEvent) {
    if (event.key?.startsWith('utrade:profile-photo:')) {
      memory.clear()
      emit()
    }
  }
  window.addEventListener('storage', handleStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', handleStorage)
  }
}

/** Foto actual (guardada o vista previa optimista). */
export function getProfilePhoto(userId: string): string | null {
  return read(userId)
}

/** Cambia la foto en pantalla al instante (sin guardar). Se usa para la vista previa optimista y para revertir. */
export function showProfilePhoto(userId: string, url: string | null) {
  memory.set(userId, url)
  emit()
}

export function useProfilePhoto(userId: string | null | undefined): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (userId ? read(userId) : null),
    () => null,
  )
}
