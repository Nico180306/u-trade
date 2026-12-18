import { apiRequest } from '../../api/client'
import type { components } from '../../api/schema'

export type PushConfig = components['schemas']['PushConfig']
export type PushPreferences = components['schemas']['PushPreferences']
export type PushPreferencesUpdateRequest =
  components['schemas']['PatchedPushPreferencesUpdateRequest']
export type PushSubscriptionCreateRequest =
  components['schemas']['PushSubscriptionCreateRequest']
export type PushSubscriptionRecord = components['schemas']['PushSubscription']

export function getPushConfig(signal?: AbortSignal): Promise<PushConfig> {
  return apiRequest<PushConfig>('/notifications/push/config/', { method: 'GET', signal })
}

export function getPushPreferences(signal?: AbortSignal): Promise<PushPreferences> {
  return apiRequest<PushPreferences>('/notifications/push/preferences/', { method: 'GET', signal })
}

export function updatePushPreferences(
  payload: PushPreferencesUpdateRequest,
): Promise<PushPreferences> {
  return apiRequest<PushPreferences>('/notifications/push/preferences/', {
    method: 'PATCH',
    body: payload,
  })
}

export function upsertPushSubscription(
  payload: PushSubscriptionCreateRequest,
): Promise<PushSubscriptionRecord> {
  return apiRequest<PushSubscriptionRecord>('/notifications/push/subscriptions/', {
    method: 'POST',
    body: payload,
  })
}

export function deletePushSubscription(endpoint: string): Promise<void> {
  return apiRequest<void>('/notifications/push/subscriptions/', {
    method: 'DELETE',
    body: { endpoint },
  })
}
