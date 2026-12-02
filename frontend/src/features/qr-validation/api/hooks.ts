import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import { PUBLIC_DISCOVERY_QUERY_KEYS } from '../../public-discovery/api'
import { RESERVATIONS_QUERY_KEYS } from '../../reservations/api'
import { SELLER_SALES_QUERY_KEYS } from '../../seller-sales/api'
import {
  getReservationQr,
  validatePickup,
  type PickupValidationRequest,
} from './qrValidationApi'

export const QR_VALIDATION_QUERY_KEYS = {
  root: ['reservations', 'qr'] as const,
  reservationQr: (reservationId: string) => ['reservations', 'qr', reservationId] as const,
}

const PUBLIC_DISCOVERY_ROOT_KEY = ['public-discovery'] as const
const RESERVATION_QR_GC_TIME_MS = 30 * 60_000

function shouldRetryQrQuery(failureCount: number, error: unknown): boolean {
  if (
    error instanceof ApiError &&
    (error.status === 401 ||
      error.status === 403 ||
      error.status === 404 ||
      error.status === 409)
  ) {
    return false
  }
  return failureCount < 1
}

export function useReservationQr(reservationId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: QR_VALIDATION_QUERY_KEYS.reservationQr(reservationId ?? ''),
    queryFn: ({ signal }) => getReservationQr(reservationId!, signal),
    enabled: Boolean(reservationId) && enabled,
    staleTime: Infinity,
    gcTime: RESERVATION_QR_GC_TIME_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: shouldRetryQrQuery,
  })
}

export function useValidatePickup(saleId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: PickupValidationRequest) => validatePickup(payload),
    onSuccess: (deliveredReservation) => {
      void queryClient.invalidateQueries({ queryKey: SELLER_SALES_QUERY_KEYS.root })
      void queryClient.invalidateQueries({ queryKey: SELLER_SALES_QUERY_KEYS.detail(saleId) })
      void queryClient.invalidateQueries({ queryKey: RESERVATIONS_QUERY_KEYS.root })
      void queryClient.invalidateQueries({
        queryKey: RESERVATIONS_QUERY_KEYS.sellerSaleList(saleId),
      })
      void queryClient.invalidateQueries({
        queryKey: RESERVATIONS_QUERY_KEYS.detail(deliveredReservation.id),
      })
      void queryClient.invalidateQueries({
        queryKey: QR_VALIDATION_QUERY_KEYS.reservationQr(deliveredReservation.id),
      })
      void queryClient.invalidateQueries({ queryKey: PUBLIC_DISCOVERY_ROOT_KEY })
      void queryClient.invalidateQueries({ queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.salesRoot })
      void queryClient.invalidateQueries({
        queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.saleDetail(saleId),
      })
    },
  })
}
