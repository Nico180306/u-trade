import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'

export type ReviewIneligibilityReason = components['schemas']['ReviewIneligibilityReasonEnum']
export type CreateReviewRequest = components['schemas']['ReviewCreateRequest']
export type Review = components['schemas']['PublicReview']
export type ReviewCreateResponse = components['schemas']['ReviewCreated']
export type PublicReviewListResponse = components['schemas']['PaginatedPublicReviewList']

export function createReview(
  reservationId: string,
  payload: CreateReviewRequest,
): Promise<ReviewCreateResponse> {
  return apiRequest<ReviewCreateResponse>(
    `/reservations/${encodeURIComponent(reservationId)}/review/`,
    {
      method: 'POST',
      body: payload,
    },
  )
}

export function listPublicSellerReviews(
  sellerId: string,
  limit = 20,
  offset = 0,
  signal?: AbortSignal,
): Promise<PublicReviewListResponse> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return apiRequest<PublicReviewListResponse>(
    `/sellers/${encodeURIComponent(sellerId)}/reviews/?${params.toString()}`,
    { method: 'GET', signal },
  )
}
