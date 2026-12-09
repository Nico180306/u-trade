import { ApiError } from '../../api/client'
import type { UserMe } from './api'

export const KNOWN_SESSION_STORAGE_KEY = 'utrade:known-session:v1'

export interface KnownUserSnapshot {
  id: string
  full_name: string
  email: string
  avatar_url?: string
  is_email_verified: boolean
  is_uisek_verified: boolean
  is_seller: boolean
  seller_profile_id: string | null
  is_staff: boolean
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

function isKnownUserSnapshot(value: unknown): value is KnownUserSnapshot {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.full_name === 'string' &&
    typeof record.email === 'string' &&
    (record.avatar_url === undefined || typeof record.avatar_url === 'string') &&
    typeof record.is_email_verified === 'boolean' &&
    typeof record.is_uisek_verified === 'boolean' &&
    typeof record.is_seller === 'boolean' &&
    (record.seller_profile_id === null || typeof record.seller_profile_id === 'string') &&
    typeof record.is_staff === 'boolean'
  )
}

export function extractKnownUserSnapshot(user: UserMe): KnownUserSnapshot {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    avatar_url: user.avatar_url,
    is_email_verified: user.is_email_verified,
    is_uisek_verified: user.is_uisek_verified,
    is_seller: user.is_seller,
    seller_profile_id: user.seller_profile_id,
    is_staff: user.is_staff,
  }
}

export function snapshotToUserMe(snapshot: KnownUserSnapshot): UserMe {
  return {
    id: snapshot.id,
    email: snapshot.email,
    full_name: snapshot.full_name,
    phone_number: '',
    avatar_url: snapshot.avatar_url ?? '',
    email_verified_at: null,
    uisek_email: null,
    uisek_email_verified_at: null,
    is_email_verified: snapshot.is_email_verified,
    is_uisek_verified: snapshot.is_uisek_verified,
    is_seller: snapshot.is_seller,
    seller_profile_id: snapshot.seller_profile_id,
    is_staff: snapshot.is_staff,
    created_at: '',
  }
}

/**
 * Persiste únicamente un snapshot mínimo de identidad de UI (sin tokens, cookies ni contraseñas)
 * para permitir el acceso offline a rutas protegidas y tickets QR cacheados en cold start.
 */
export function saveKnownSession(user: UserMe): { userChanged: boolean; previousUserId: string | null } {
  const storage = getStorage()
  if (!storage) {
    return { userChanged: false, previousUserId: null }
  }
  const previousUserId = loadKnownSession()?.id ?? null
  const userChanged = previousUserId !== null && previousUserId !== user.id
  try {
    storage.setItem(KNOWN_SESSION_STORAGE_KEY, JSON.stringify(extractKnownUserSnapshot(user)))
  } catch {
    // Quota excedida o modo privado restrictivo: continuar sin fallar.
  }
  return { userChanged, previousUserId }
}

export function loadKnownSession(): UserMe | null {
  const storage = getStorage()
  if (!storage) {
    return null
  }
  try {
    const raw = storage.getItem(KNOWN_SESSION_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (!isKnownUserSnapshot(parsed)) {
      storage.removeItem(KNOWN_SESSION_STORAGE_KEY)
      return null
    }
    return snapshotToUserMe(parsed)
  } catch {
    return null
  }
}

export function clearKnownSession(): void {
  const storage = getStorage()
  if (!storage) {
    return
  }
  try {
    storage.removeItem(KNOWN_SESSION_STORAGE_KEY)
  } catch {
    // Ignorar errores de almacenamiento.
  }
}

/**
 * True cuando el servidor confirmó explícitamente que no existe sesión válida.
 * Django SessionAuthentication responde 403 con code='NOT_AUTHENTICATED' (o 401).
 */
export function isAuthInvalidError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 401 || error.code === 'NOT_AUTHENTICATED')
  )
}

/**
 * True cuando el fallo proviene de falta de conectividad / red sin una respuesta de
 * autenticación o autorización del servidor (401/403).
 */
export function isOfflineOrNetworkError(error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403 || error.code === 'NOT_AUTHENTICATED') {
      return false
    }
    if (error.status === 0 || error.code === 'NETWORK_ERROR') {
      return true
    }
    return typeof navigator !== 'undefined' && navigator.onLine === false
  }
  if (error instanceof TypeError) {
    return true
  }
  return typeof navigator !== 'undefined' && navigator.onLine === false
}
