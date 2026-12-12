import { useQuery } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import { SILENT_REFETCH_META } from '../../../shared/lib/queryMeta'
import {
  getPublicSaleDetail,
  getPublicSales,
  type PublicSalesFilters,
} from './publicDiscoveryApi'

export const PUBLIC_DISCOVERY_QUERY_KEYS = {
  root: ['public-discovery'] as const,
  salesRoot: ['public-discovery', 'sales'] as const,
  sales: (filters: PublicSalesFilters) =>
    [
      'public-discovery',
      'sales',
      filters.scope,
      filters.phase ?? 'ALL',
      filters.sellerId ?? '',
    ] as const,
  saleDetail: (saleId: string) =>
    ['public-discovery', 'sale-detail', saleId] as const,
}

export function usePublicSales(filters: PublicSalesFilters) {
  return useQuery({
    queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.sales(filters),
    queryFn: ({ signal }) => getPublicSales(filters, signal),
    refetchInterval: 30_000,
    meta: SILENT_REFETCH_META,
    refetchIntervalInBackground: false,
  })
}

export function usePublicSaleDetail(saleId: string | undefined) {
  return useQuery({
    queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.saleDetail(saleId ?? ''),
    queryFn: ({ signal }) => getPublicSaleDetail(saleId!, signal),
    enabled: Boolean(saleId),
    retry: (failureCount, error) => {
      if (error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND')) {
        return false
      }
      return failureCount < 1
    },
    refetchInterval: 30_000,
    meta: SILENT_REFETCH_META,
    refetchIntervalInBackground: false,
  })
}
