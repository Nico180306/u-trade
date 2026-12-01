import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'

export type MyPenaltiesResponse = components['schemas']['PenaltiesOverview']
export type PenaltyStrike = components['schemas']['Strike']
export type NoShowDispute = components['schemas']['Dispute']
export type NoShowDisputeStatus = components['schemas']['DisputeStatusEnum']
export type CreateNoShowDisputeRequest = components['schemas']['DisputeCreateRequest']
type CreatedNoShowDispute = components['schemas']['DisputeCreated']

export function getMyPenalties(signal?: AbortSignal): Promise<MyPenaltiesResponse> {
  return apiRequest<MyPenaltiesResponse>('/penalties/me/', {
    method: 'GET',
    signal,
  })
}

export function createNoShowDispute(
  strikeId: string,
  payload: CreateNoShowDisputeRequest,
): Promise<CreatedNoShowDispute> {
  return apiRequest<CreatedNoShowDispute>(
    `/penalties/${encodeURIComponent(strikeId)}/dispute/`,
    {
      method: 'POST',
      body: payload,
    },
  )
}
