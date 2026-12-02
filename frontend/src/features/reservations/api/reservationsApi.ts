import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'
import type { ReviewIneligibilityReason } from '../../reviews/api/reviewsApi'

export type PaymentMethod = components['schemas']['PaymentMethodEnum']
export type PublicSaleDetail = components['schemas']['PublicSaleDetail']
export type PublicSaleItem = components['schemas']['PublicSaleItem']
export type ReservationBuyer = components['schemas']['ReservationBuyer']
export type ReservationCreateRequest = components['schemas']['ReservationCreateRequest']
interface ReservationReviewEligibility {
  readonly can_review: boolean
  readonly review_ineligibility_reason: ReviewIneligibilityReason | null
}

export type Reservation = components['schemas']['Reservation'] & ReservationReviewEligibility
export type ReservationDetail = components['schemas']['ReservationDetail'] &
  ReservationReviewEligibility
export type ReservationItemInputRequest = components['schemas']['ReservationItemInputRequest']
export type ReservationLine = components['schemas']['ReservationLine']
export type ReservationListResponse = Omit<
  components['schemas']['ReservationListResponse'],
  'results'
> & {
  results: Reservation[]
}
export type ReservationReleaseRequest = components['schemas']['ReservationReleaseRequest']
export type ReservationSale = components['schemas']['ReservationSale']
export type ReservationSeller = components['schemas']['ReservationSeller']
export type ReservationStatus = components['schemas']['ReservationStatusEnum']
export type SellerReservation = components['schemas']['SellerReservation']
export type SellerReservationDetail = components['schemas']['SellerReservationDetail']
export type SellerReservationListResponse = components['schemas']['SellerReservationListResponse']

export function createReservation(
  payload: ReservationCreateRequest,
  idempotencyKey = payload.client_request_id,
): Promise<ReservationDetail> {
  return apiRequest<ReservationDetail>('/reservations/', {
    method: 'POST',
    body: payload,
    headers: {
      'Idempotency-Key': idempotencyKey,
    },
  })
}

export function listMyReservations(signal?: AbortSignal): Promise<ReservationListResponse> {
  return apiRequest<ReservationListResponse>('/reservations/me/', {
    method: 'GET',
    signal,
  })
}

export function getMyReservation(
  reservationId: string,
  signal?: AbortSignal,
): Promise<ReservationDetail> {
  return apiRequest<ReservationDetail>(`/reservations/${encodeURIComponent(reservationId)}/`, {
    method: 'GET',
    signal,
  })
}

export function cancelMyReservation(reservationId: string): Promise<ReservationDetail> {
  return apiRequest<ReservationDetail>(
    `/reservations/${encodeURIComponent(reservationId)}/cancel/`,
    {
      method: 'POST',
    },
  )
}

export function listSellerSaleReservations(
  saleId: string,
  signal?: AbortSignal,
): Promise<SellerReservationListResponse> {
  return apiRequest<SellerReservationListResponse>(
    `/seller/sales/${encodeURIComponent(saleId)}/reservations/`,
    {
      method: 'GET',
      signal,
    },
  )
}

export function releaseSellerReservation(
  reservationId: string,
  payload: ReservationReleaseRequest,
): Promise<SellerReservationDetail> {
  return apiRequest<SellerReservationDetail>(
    `/seller/reservations/${encodeURIComponent(reservationId)}/release/`,
    {
      method: 'POST',
      body: payload,
    },
  )
}
