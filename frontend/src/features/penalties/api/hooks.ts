import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import { useCurrentUser } from '../../auth/hooks'
import { RESERVATIONS_QUERY_KEYS } from '../../reservations/api/hooks'
import { createNoShowDispute, getMyPenalties } from './penaltiesApi'

export const PENALTIES_QUERY_KEYS = {
  root: ['penalties'] as const,
  mine: (userId: string | null) => ['penalties', 'me', userId] as const,
}

export function useMyPenalties(enabled = true) {
  const { data: user } = useCurrentUser()
  const userId = user?.id ?? null

  return useQuery({
    queryKey: PENALTIES_QUERY_KEYS.mine(userId),
    queryFn: ({ signal }) => getMyPenalties(signal),
    enabled: enabled && Boolean(userId),
    retry: (failureCount, error) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        return false
      }
      return failureCount < 1
    },
  })
}

export function useCreateNoShowDispute(reservationId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (reason: string) => createNoShowDispute(reservationId, { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PENALTIES_QUERY_KEYS.root })
      void queryClient.invalidateQueries({ queryKey: RESERVATIONS_QUERY_KEYS.root })
      void queryClient.invalidateQueries({
        queryKey: RESERVATIONS_QUERY_KEYS.detail(reservationId),
      })
    },
  })
}
