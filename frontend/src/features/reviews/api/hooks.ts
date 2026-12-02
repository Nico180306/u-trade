import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import { PUBLIC_DISCOVERY_QUERY_KEYS } from '../../public-discovery/api'
import { SELLER_QUERY_KEYS } from '../../seller-onboarding/api/hooks'
import { createReview, listPublicSellerReviews, type CreateReviewRequest } from './reviewsApi'

export const REVIEW_QUERY_KEYS = {
  root: ['reviews'] as const,
  seller: (sellerId: string) => ['reviews', 'seller', sellerId] as const,
  sellerPage: (sellerId: string, offset: number) =>
    ['reviews', 'seller', sellerId, offset] as const,
}

export function usePublicSellerReviews(
  sellerId: string | undefined,
  offset = 0,
  enabled = true,
) {
  return useQuery({
    queryKey: REVIEW_QUERY_KEYS.sellerPage(sellerId ?? '', offset),
    queryFn: ({ signal }) => listPublicSellerReviews(sellerId!, 20, offset, signal),
    enabled: Boolean(sellerId) && enabled,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === 404) return false
      return failureCount < 1
    },
  })
}

export function useCreateReview(reservationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateReviewRequest) => createReview(reservationId, payload),
    onSuccess: (review) => {
      void queryClient.invalidateQueries({ queryKey: ['reservations'] })
      void queryClient.invalidateQueries({
        queryKey: REVIEW_QUERY_KEYS.seller(review.seller_id),
      })
      void queryClient.invalidateQueries({
        queryKey: SELLER_QUERY_KEYS.publicProfile(review.seller_id),
      })
      void queryClient.invalidateQueries({
        queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.salesRoot,
      })
    },
  })
}
