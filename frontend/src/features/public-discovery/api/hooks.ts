import { queryOptions, useQuery } from '@tanstack/react-query'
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

/** La venta no existe o el ID guardado no es válido (404, o 400 por un ID mal formado). */
export function isSaleUnavailableError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 404 || error.code === 'NOT_FOUND' || error.status === 400)
  )
}

/**
 * Consulta del detalle de una venta: la comparten el detalle (con polling) y Favoritos (sin polling),
 * así que una venta vista en un lado ya está en caché en el otro.
 */
export function publicSaleDetailQueryOptions(saleId: string) {
  return queryOptions({
    queryKey: PUBLIC_DISCOVERY_QUERY_KEYS.saleDetail(saleId),
    queryFn: ({ signal }) => getPublicSaleDetail(saleId, signal),
    retry: (failureCount, error) => {
      if (isSaleUnavailableError(error)) {
        return false
      }
      return failureCount < 1
    },
    refetchInterval: 30_000,
    meta: SILENT_REFETCH_META,
    refetchIntervalInBackground: false,
  })
}

export function usePublicSaleDetail(saleId: string | undefined) {
  return useQuery({
    ...publicSaleDetailQueryOptions(saleId ?? ''),
    enabled: Boolean(saleId),
  })
}
