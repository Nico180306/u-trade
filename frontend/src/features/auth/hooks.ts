import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  changePassword,
  clearAuthLocalState,
  clearLocalStateOnUserChange,
  confirmPasswordReset,
  deleteAccount,
  fetchCsrfCookie,
  getCurrentUser,
  getHealth,
  login,
  logout,
  register,
  requestPasswordReset,
  updateProfile,
  type AccountDeleteRequest,
  type LoginRequest,
  type PasswordChangeRequest,
  type PasswordResetConfirmRequest,
  type PasswordResetRequest,
  type ProfileUpdateRequest,
  type RegisterRequest,
  type UserMe,
} from './api'
import { markDeviceSignedIn } from './authDeviceHint'
import { saveKnownSession } from './sessionCache'

export const AUTH_QUERY_KEYS = {
  me: ['auth', 'me'] as const,
  health: ['core', 'health'] as const,
}

function persistAuthenticatedUser(user: UserMe) {
  const { userChanged, previousUserId } = saveKnownSession(user)
  if (userChanged) {
    clearLocalStateOnUserChange(previousUserId)
  }
}

/** Sincroniza el usuario actualizado tanto en React Query (`/auth/me/`) como en `sessionCache`. */
export function syncAuthenticatedUser(queryClient: QueryClient, user: UserMe) {
  persistAuthenticatedUser(user)
  queryClient.setQueryData(AUTH_QUERY_KEYS.me, user)
}

export function useCurrentUser() {
  return useQuery({
    queryKey: AUTH_QUERY_KEYS.me,
    queryFn: ({ signal }) => getCurrentUser(signal),
    networkMode: 'always',
    retry: false,
    staleTime: 60_000,
    refetchOnReconnect: true,
  })
}

export function useHealth() {
  return useQuery({
    queryKey: AUTH_QUERY_KEYS.health,
    queryFn: ({ signal }) => getHealth(signal),
    retry: false,
  })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: LoginRequest) => login(payload),
    onSuccess: (user) => {
      markDeviceSignedIn()
      syncAuthenticatedUser(queryClient, user)
      void queryClient.invalidateQueries({ queryKey: ['reviews'] })
    },
  })
}

export function useRegister() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: RegisterRequest) => register(payload),
    onSuccess: (user) => {
      markDeviceSignedIn()
      syncAuthenticatedUser(queryClient, user)
      void queryClient.invalidateQueries({ queryKey: ['reviews'] })
    },
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => logout(),
    onSuccess: () => {
      clearAuthLocalState()
      queryClient.setQueryData(AUTH_QUERY_KEYS.me, null)
      queryClient.removeQueries({ queryKey: ['reservations'] })
      queryClient.removeQueries({ queryKey: ['seller-sales'] })
      queryClient.removeQueries({ queryKey: ['notifications'] })
      void queryClient.invalidateQueries({ queryKey: ['reviews'] })
      void fetchCsrfCookie().catch(() => undefined)
    },
  })
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ProfileUpdateRequest) => updateProfile(payload),
    onSuccess: (user) => {
      syncAuthenticatedUser(queryClient, user)
    },
  })
}

export function usePasswordChange() {
  return useMutation({
    mutationFn: (payload: PasswordChangeRequest) => changePassword(payload),
  })
}

export function usePasswordResetRequest() {
  return useMutation({
    mutationFn: (payload: PasswordResetRequest) => requestPasswordReset(payload),
  })
}

export function usePasswordResetConfirm() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PasswordResetConfirmRequest) => confirmPasswordReset(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me })
    },
  })
}

export function useDeleteAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AccountDeleteRequest) => deleteAccount(payload),
    onSuccess: () => {
      clearAuthLocalState()
      queryClient.setQueryData(AUTH_QUERY_KEYS.me, null)
      queryClient.removeQueries({ queryKey: ['reservations'] })
      queryClient.removeQueries({ queryKey: ['seller-sales'] })
      queryClient.removeQueries({ queryKey: ['notifications'] })
      void queryClient.invalidateQueries({ queryKey: ['reviews'] })
      void fetchCsrfCookie().catch(() => undefined)
    },
  })
}
