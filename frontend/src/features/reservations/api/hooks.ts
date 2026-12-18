import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import { SILENT_REFETCH_META } from '../../../shared/lib/queryMeta'
import { AUTH_QUERY_KEYS } from '../../auth/hooks'
import type { UserMe } from '../../auth/api'
import { isOfflineOrNetworkError, loadKnownSession } from '../../auth/sessionCache'
import { PUBLIC_DISCOVERY_QUERY_KEYS } from '../../public-discovery/api'
import { SELLER_SALES_QUERY_KEYS } from '../../seller-sales/api'
import {
  loadOfflineReservationDetail,
  loadOfflineReservationsList,
  removeOfflineReservation,
  saveOfflineReservationsList,
  upsertOfflineReservation,
} from '../offlineCache'
import {
  cancelMyReservation,
  createReservation,
  getMyReservation,
  listMyReservations,
  listSellerSaleReservations,
  releaseSellerReservation,
  type ReservationCreateRequest,
  type ReservationDetail,
  type ReservationListResponse,
  type ReservationReleaseRequest,
} from './reservationsApi'

export type OfflineAware<T> = T & {
  offlineCached?: boolean
  offlineCachedAt?: string
}

export const RESERVATIONS_QUERY_KEYS = {
  root: ['reservations'] as const,
  myList: () => ['reservations', 'me'] as const,
  detail: (reservationId: string) => ['reservations', 'detail', reservationId] as const,
  sellerSaleList: (saleId: string) => ['reservations', 'seller-sale', saleId] as const,
}

const PUBLIC_DISCOVERY_ROOT_KEY = ['public-discovery'] as const

function resolveCurrentUserId(queryClient: QueryClient): string | null {
  const cachedUser = queryClient.getQueryData<UserMe | null>(AUTH_QUERY_KEYS.me)
  return cachedUser?.id ?? loadKnownSession()?.id ?? null
}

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
  if (isOfflineOrNetworkError(error) && typeof navigator !== 'undefined' && !navigator.onLine) {
    return false
  }
  return failureCount < 1
}

export function useMyReservations(enabled = true) {
  const queryClient = useQueryClient()
  return useQuery<OfflineAware<ReservationListResponse>>({
    queryKey: RESERVATIONS_QUERY_KEYS.myList(),
    queryFn: async ({ signal }) => {
      const userId = resolveCurrentUserId(queryClient)
      try {
        const response = await listMyReservations(signal)
        if (userId) {
          saveOfflineReservationsList(userId, response.results)
        }
        return response
      } catch (error) {
        if (userId && isOfflineOrNetworkError(error)) {
          const cached = loadOfflineReservationsList(userId)
          if (cached) {
            return {
              server_time: cached.server_time,
              results: cached.results,
              offlineCached: true,
              offlineCachedAt: cached.savedAt,
            }
          }
        }
        throw error
      }
    },
    enabled,
    networkMode: 'always',
    refetchOnReconnect: true,
    retry: shouldRetryReservationQuery,
  })
}

export function useMyReservation(reservationId: string | undefined, enabled = true) {
  const queryClient = useQueryClient()
  return useQuery<OfflineAware<ReservationDetail>>({
    queryKey: RESERVATIONS_QUERY_KEYS.detail(reservationId ?? ''),
    queryFn: async ({ signal }) => {
      const userId = resolveCurrentUserId(queryClient)
      try {
        const reservation = await getMyReservation(reservationId!, signal)
        if (userId) {
          upsertOfflineReservation(userId, reservation)
        }
        return reservation
      } catch (error) {
        if (userId && reservationId && isOfflineOrNetworkError(error)) {
          const cached = loadOfflineReservationDetail(userId, reservationId)
          if (cached) {
            return {
              ...cached.reservation,
              offlineCached: true,
              offlineCachedAt: cached.savedAt,
            }
          }
        }
        throw error
      }
    },
    enabled: Boolean(reservationId) && enabled,
    networkMode: 'always',
    refetchOnReconnect: true,
    retry: shouldRetryReservationQuery,
  })
}

export const SELLER_RESERVATIONS_POLL_MS = 20_000

export function useSellerSaleReservations(saleId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: RESERVATIONS_QUERY_KEYS.sellerSaleList(saleId ?? ''),
    queryFn: ({ signal }) => listSellerSaleReservations(saleId!, signal),
    enabled: Boolean(saleId) && enabled,
    refetchInterval: SELLER_RESERVATIONS_POLL_MS,
    refetchIntervalInBackground: false,
    meta: SILENT_REFETCH_META,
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
      const userId = resolveCurrentUserId(queryClient)
      if (userId) {
        upsertOfflineReservation(userId, reservation)
      }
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
      const userId = resolveCurrentUserId(queryClient)
      if (userId) {
        removeOfflineReservation(userId, reservation.id)
      }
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
