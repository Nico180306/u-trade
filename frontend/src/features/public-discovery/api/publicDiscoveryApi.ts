import { apiRequest } from '../../../api/client'
import type {
  PublicSaleDetailResponse,
  PublicSalesResponse,
  PublicSalePhase,
} from '../publicDiscovery.types'

export interface PublicSalesFilters {
  scope: 'today'
  phase?: PublicSalePhase
  sellerId?: string
}

export async function getPublicSales(
  filters: PublicSalesFilters,
  signal?: AbortSignal,
): Promise<PublicSalesResponse> {
  const searchParams = new URLSearchParams({ scope: filters.scope })

  if (filters.phase) {
    searchParams.set('phase', filters.phase)
  }
  if (filters.sellerId?.trim()) {
    searchParams.set('seller_id', filters.sellerId)
  }

  return apiRequest<PublicSalesResponse>(`/sales/?${searchParams.toString()}`, { signal })
}

export async function getPublicSaleDetail(
  saleId: string,
  signal?: AbortSignal,
): Promise<PublicSaleDetailResponse> {
  return apiRequest<PublicSaleDetailResponse>(`/sales/${encodeURIComponent(saleId)}/`, {
    signal,
  })
}
