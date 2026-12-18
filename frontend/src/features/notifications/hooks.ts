import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getPushConfig,
  getPushPreferences,
  updatePushPreferences,
  upsertPushSubscription,
  type PushPreferences,
  type PushPreferencesUpdateRequest,
} from './api'
import {
  getExistingPushSubscription,
  getNotificationPermission,
  isPushSupported,
  needsIosHomeScreenInstall,
  subscribeCurrentDevice,
  unsubscribeCurrentDeviceBestEffort,
  type PushPermissionState,
} from './pushClient'

export const PUSH_QUERY_KEYS = {
  all: ['notifications', 'push'] as const,
  config: ['notifications', 'push', 'config'] as const,
  preferences: ['notifications', 'push', 'preferences'] as const,
  device: ['notifications', 'push', 'device'] as const,
}

export interface DevicePushSnapshot {
  permission: PushPermissionState
  subscribed: boolean
}

export function usePushConfig(enabled = true) {
  return useQuery({
    queryKey: PUSH_QUERY_KEYS.config,
    queryFn: ({ signal }) => getPushConfig(signal),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

export function usePushPreferences(enabled = true) {
  return useQuery({
    queryKey: PUSH_QUERY_KEYS.preferences,
    queryFn: ({ signal }) => getPushPreferences(signal),
    enabled,
    staleTime: 60_000,
    retry: false,
  })
}

export function useUpdatePushPreferences() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PushPreferencesUpdateRequest) => updatePushPreferences(payload),
    onSuccess: (updated: PushPreferences) => {
      queryClient.setQueryData(PUSH_QUERY_KEYS.preferences, updated)
    },
  })
}

export function useDevicePushState(enabled = true) {
  const queryClient = useQueryClient()
  const supported = isPushSupported()
  const needsIosInstall = needsIosHomeScreenInstall()
  const shouldQuery = enabled && supported && !needsIosInstall

  const deviceQuery = useQuery<DevicePushSnapshot>({
    queryKey: PUSH_QUERY_KEYS.device,
    queryFn: async () => {
      const sub = await getExistingPushSubscription()
      const currentPermission = getNotificationPermission()
      return {
        permission: currentPermission,
        subscribed: sub !== null && currentPermission === 'granted',
      }
    },
    enabled: shouldQuery,
    staleTime: 0,
    retry: false,
  })

  const permission = deviceQuery.data?.permission ?? getNotificationPermission()
  const deviceSubscribed = deviceQuery.data?.subscribed ?? false
  const checkingDevice = shouldQuery && deviceQuery.isPending

  function setDeviceSubscribed(subscribed: boolean) {
    queryClient.setQueryData<DevicePushSnapshot>(PUSH_QUERY_KEYS.device, (previous) => ({
      permission: previous?.permission ?? getNotificationPermission(),
      subscribed,
    }))
  }

  function setPermission(nextPermission: PushPermissionState) {
    queryClient.setQueryData<DevicePushSnapshot>(PUSH_QUERY_KEYS.device, (previous) => ({
      permission: nextPermission,
      subscribed: nextPermission === 'granted' ? (previous?.subscribed ?? false) : false,
    }))
  }

  return {
    supported,
    needsIosInstall,
    permission,
    deviceSubscribed,
    checkingDevice,
    setDeviceSubscribed,
    setPermission,
  }
}

export function usePushDeviceActions(publicKey: string) {
  const queryClient = useQueryClient()

  const enableMutation = useMutation({
    mutationFn: async () => {
      const payload = await subscribeCurrentDevice(publicKey)
      return upsertPushSubscription(payload)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.preferences })
      void queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.device })
    },
  })

  const disableMutation = useMutation({
    mutationFn: async () => {
      await unsubscribeCurrentDeviceBestEffort()
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.preferences })
      void queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.device })
    },
  })

  return { enableMutation, disableMutation }
}
