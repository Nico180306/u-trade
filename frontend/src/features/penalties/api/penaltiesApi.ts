import { apiRequest } from '../../../api/client'
import type {
  CreateNoShowDisputeRequest,
  MyPenaltiesResponse,
  NoShowDispute,
} from './penalties.types'

export function getMyPenalties(signal?: AbortSignal): Promise<MyPenaltiesResponse> {
  return apiRequest<MyPenaltiesResponse>('/me/penalties/', {
    method: 'GET',
    signal,
  })
}

export function createNoShowDispute(
  reservationId: string,
  payload: CreateNoShowDisputeRequest,
): Promise<NoShowDispute> {
  return apiRequest<NoShowDispute>(
    `/reservations/${encodeURIComponent(reservationId)}/dispute/`,
    {
      method: 'POST',
      body: payload,
    },
  )
}
