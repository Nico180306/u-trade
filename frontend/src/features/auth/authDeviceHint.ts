import { useSyncExternalStore } from 'react'
import type { AuthModalTab } from './components/AuthModal'

/**
 * Señal mínima de dispositivo sin PII (no guarda correos, nombres ni tokens).
 * Solo indica si en este navegador ya se inició sesión o se creó una cuenta antes,
 * y NO se borra al cerrar sesión para que usuarios recurrentes vuelvan a "Iniciar sesión".
 */
export const AUTH_DEVICE_HINT_KEY = 'utrade:has-signed-in'

const listeners = new Set<() => void>()

function emitChange(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function hasDeviceSignedInBefore(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false
    }
    return window.localStorage.getItem(AUTH_DEVICE_HINT_KEY) === '1'
  } catch {
    return false
  }
}

export function markDeviceSignedIn(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return
    }
    window.localStorage.setItem(AUTH_DEVICE_HINT_KEY, '1')
    emitChange()
  } catch {
    // Modo privado restrictivo o cuota excedida: continuar sin fallar.
  }
}

export function getDefaultAuthMode(): AuthModalTab {
  return hasDeviceSignedInBefore() ? 'login' : 'register'
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  function handleStorage(event: StorageEvent) {
    if (event.key === null || event.key === AUTH_DEVICE_HINT_KEY) {
      callback()
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage)
  }
  return () => {
    listeners.delete(callback)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage)
    }
  }
}

export function useDeviceHasSignedIn(): boolean {
  return useSyncExternalStore(subscribe, hasDeviceSignedInBefore, () => false)
}
