import { apiRequest, fetchCsrfCookie } from '../../api/client'
import type { components } from '../../api/schema'
import { clearAuthenticatedFavorites, clearFavorites } from '../public-discovery/favorites'
import { clearOfflineTicketsCache } from '../reservations/offlineCache'
import { unsubscribeCurrentDeviceBestEffort } from '../notifications/pushClient'
import { clearProfilePhotos } from './components/avatar/profilePhotoStore'
import {
  clearKnownSession,
  isAuthInvalidError,
  isOfflineOrNetworkError,
  loadKnownSession,
  saveKnownSession,
} from './sessionCache'

export type UserMe = components['schemas']['UserMe']
export type LoginRequest = components['schemas']['LoginRequest']
export type RegisterRequest = components['schemas']['RegisterRequest']
export type ProfileUpdateRequest = components['schemas']['PatchedProfileUpdateRequest']
export type PasswordChangeRequest = components['schemas']['PasswordChangeRequest']
export type PasswordResetRequest = components['schemas']['PasswordResetRequestRequest']
export type PasswordResetConfirmRequest = components['schemas']['PasswordResetConfirmRequest']
export type AccountDeleteRequest = components['schemas']['AccountDeleteRequest']
export type HealthResponse = components['schemas']['HealthResponse']

/** Limpia todo el estado local ligado a la sesión en este dispositivo (logout / eliminación de cuenta). */
export function clearAuthLocalState(): void {
  clearKnownSession()
  clearOfflineTicketsCache()
  clearFavorites()
  clearProfilePhotos()
}

/** Limpia datos locales de una cuenta anterior cuando cambia el usuario autenticado. */
export function clearLocalStateOnUserChange(previousUserId: string | null): void {
  clearOfflineTicketsCache()
  clearFavorites(previousUserId ?? undefined)
  clearProfilePhotos(previousUserId ?? undefined)
}

/** Limpia el estado local cuando el servidor confirma 401 / NOT_AUTHENTICATED. */
export function clearAuthLocalStateOnInvalidAuth(): void {
  const hadSession = loadKnownSession() !== null
  clearKnownSession()
  clearOfflineTicketsCache()
  clearProfilePhotos()
  if (hadSession) {
    clearFavorites()
  } else {
    clearAuthenticatedFavorites()
  }
}

export async function getCurrentUser(signal?: AbortSignal): Promise<UserMe | null> {
  try {
    const user = await apiRequest<UserMe>('/auth/me/', { method: 'GET', signal })
    const { userChanged, previousUserId } = saveKnownSession(user)
    if (userChanged) {
      clearLocalStateOnUserChange(previousUserId)
    }
    return user
  } catch (error) {
    if (isAuthInvalidError(error)) {
      clearAuthLocalStateOnInvalidAuth()
      return null
    }
    if (isOfflineOrNetworkError(error)) {
      const cachedUser = loadKnownSession()
      if (cachedUser) {
        return cachedUser
      }
    }
    throw error
  }
}

export function login(payload: LoginRequest): Promise<UserMe> {
  return apiRequest<UserMe>('/auth/login/', { method: 'POST', body: payload })
}

export function register(payload: RegisterRequest): Promise<UserMe> {
  return apiRequest<UserMe>('/auth/register/', { method: 'POST', body: payload })
}

export async function logout(): Promise<void> {
  await unsubscribeCurrentDeviceBestEffort()
  return apiRequest<void>('/auth/logout/', { method: 'POST' })
}

export function updateProfile(payload: ProfileUpdateRequest): Promise<UserMe> {
  return apiRequest<UserMe>('/auth/me/', { method: 'PATCH', body: payload })
}

export function changePassword(payload: PasswordChangeRequest): Promise<void> {
  return apiRequest<void>('/auth/password-change/', { method: 'POST', body: payload })
}

export function requestPasswordReset(payload: PasswordResetRequest): Promise<void> {
  return apiRequest<void>('/auth/password-reset/request/', { method: 'POST', body: payload })
}

export function confirmPasswordReset(payload: PasswordResetConfirmRequest): Promise<void> {
  return apiRequest<void>('/auth/password-reset/confirm/', { method: 'POST', body: payload })
}

export async function deleteAccount(payload: AccountDeleteRequest): Promise<void> {
  await unsubscribeCurrentDeviceBestEffort()
  return apiRequest<void>('/auth/me/delete/', { method: 'POST', body: payload })
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health/', { method: 'GET', signal })
}

export { fetchCsrfCookie }
