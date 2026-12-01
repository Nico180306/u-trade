import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import { PUBLIC_DISCOVERY_QUERY_KEYS } from '../../public-discovery/api'
import { SELLER_SALES_QUERY_KEYS } from '../../seller-sales/api'
import {
  cancelMyReservation,
  createReservation,
  getMyReservation,
  listMyReservations,
  listSellerSaleReservations,
  releaseSellerReservation,
  type ReservationCreateRequest,
  type ReservationReleaseRequest,
} from './reservationsApi'

export const RESERVATIONS_QUERY_KEYS = {
  root: ['reservations'] as const,
  myList: () => ['reservations', 'me'] as const,
  detail: (reservationId: string) => ['reservations', 'detail', reservationId] as const,
  sellerSaleList: (saleId: string) => ['reservations', 'seller-sale', saleId] as const,
}

const PUBLIC_DISCOVERY_ROOT_KEY = ['public-discovery'] as const

function invalidateReservationCrossQueries(
  queryClient: QueryClient,
  options?: { saleId?: string; reservationId?: string },
) {
  void queryClient.invalidateQueries({ queryKey: RESERVATIONS_QUERY_KEYS.root })
  void queryClient.invalidateQueries({ queryKey: SELLER_SALES_QUERY_KEYS.root })
  void queryClient.invalidateQueries({ queryKey: PUBLIC_DISCOVERY_ROOT_KEY })
  void queryClient.invalidateQueries({ queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.salesRoot })

  if (options?.saleId) {
    void queryClient.invalidateQueries({
      queryKey: SELLER_SALES_QUERY_KEYS.detail(options.saleId),
    })
    void queryClient.invalidateQueries({
      queryKey: RESERVATIONS_QUERY_KEYS.sellerSaleList(options.saleId),
    })
    void queryClient.invalidateQueries({
      queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.saleDetail(options.saleId),
    })
  }

  if (options?.reservationId) {
    void queryClient.invalidateQueries({
      queryKey: RESERVATIONS_QUERY_KEYS.detail(options.reservationId),
    })
  }
}

function shouldRetryReservationQuery(failureCount: number, error: unknown): boolean {
  if (
    error instanceof ApiError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
  ) {
    return false
  }
  return failureCount < 1
}

export function useMyReservations(enabled = true) {
  return useQuery({
    queryKey: RESERVATIONS_QUERY_KEYS.myList(),
    queryFn: ({ signal }) => listMyReservations(signal),
    enabled,
    retry: shouldRetryReservationQuery,
  })
}

export function useMyReservation(reservationId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: RESERVATIONS_QUERY_KEYS.detail(reservationId ?? ''),
    queryFn: ({ signal }) => getMyReservation(reservationId!, signal),
    enabled: Boolean(reservationId) && enabled,
    retry: shouldRetryReservationQuery,
  })
}

export function useSellerSaleReservations(saleId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: RESERVATIONS_QUERY_KEYS.sellerSaleList(saleId ?? ''),
    queryFn: ({ signal }) => listSellerSaleReservations(saleId!, signal),
    enabled: Boolean(saleId) && enabled,
    retry: shouldRetryReservationQuery,
  })
}

export interface CreateReservationMutationInput {
  payload: ReservationCreateRequest
  idempotencyKey?: string
}

export function useCreateReservation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ payload, idempotencyKey }: CreateReservationMutationInput) =>
      createReservation(payload, idempotencyKey ?? payload.client_request_id),
    onSuccess: (reservation) => {
      queryClient.setQueryData(RESERVATIONS_QUERY_KEYS.detail(reservation.id), reservation)
      invalidateReservationCrossQueries(queryClient, {
        saleId: reservation.sale.id,
        reservationId: reservation.id,
      })
    },
  })
}

export function useCancelMyReservation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (reservationId: string) => cancelMyReservation(reservationId),
    onSuccess: (reservation) => {
      queryClient.setQueryData(RESERVATIONS_QUERY_KEYS.detail(reservation.id), reservation)
      invalidateReservationCrossQueries(queryClient, {
        saleId: reservation.sale.id,
        reservationId: reservation.id,
      })
    },
  })
}

export function useReleaseSellerReservation(saleId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      reservationId,
      payload,
    }: {
      reservationId: string
      payload: ReservationReleaseRequest
    }) => releaseSellerReservation(reservationId, payload),
    onSuccess: (reservation) => {
      invalidateReservationCrossQueries(queryClient, {
        saleId,
        reservationId: reservation.id,
      })
    },
  })
}
