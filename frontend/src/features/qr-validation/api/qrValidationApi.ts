import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'

export type ReservationQRResponse = components['schemas']['ReservationQRResponse']
export type PickupValidationRequest = components['schemas']['PickupValidationRequest']
export type SellerReservationDetail = components['schemas']['SellerReservationDetail']

export function getReservationQr(
  reservationId: string,
  signal?: AbortSignal,
): Promise<ReservationQRResponse> {
  return apiRequest<ReservationQRResponse>(
    `/reservations/${encodeURIComponent(reservationId)}/qr/`,
    {
      method: 'GET',
      signal,
    },
  )
}

export function validatePickup(
  payload: PickupValidationRequest,
): Promise<SellerReservationDetail> {
  return apiRequest<SellerReservationDetail>('/seller/reservations/validate-pickup/', {
    method: 'POST',
    body: payload,
  })
}
