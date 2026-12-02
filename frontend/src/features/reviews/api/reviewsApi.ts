import { apiRequest } from '../../../api/client'

export type ReviewIneligibilityReason =
  | 'NOT_DELIVERED'
  | 'ALREADY_REVIEWED'
  | 'SELLER_COOLDOWN_30D'

export interface CreateReviewRequest {
  rating: number
  comment?: string
}

export interface Review {
  id: string
  rating: number
  comment: string
  created_at: string
  buyer_display_name: string
  is_uisek_verified_buyer: boolean
}

export interface ReviewCreateResponse {
  id: string
  reservation_id: string
  seller_id: string
  rating: number
  comment: string
  created_at: string
}

export interface PublicReviewListResponse {
  count: number
  next: string | null
  previous: string | null
  results: Review[]
}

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
