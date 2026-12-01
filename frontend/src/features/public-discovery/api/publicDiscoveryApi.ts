import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'

export type PublicSalePhase = components['schemas']['PhaseEnum']
export type PublicPaymentMethod = components['schemas']['PaymentMethodEnum']
export type PublicSaleSummary = components['schemas']['PublicSaleSummary']
export type PublicSaleDetail = components['schemas']['PublicSaleDetail']
export type PublicSaleItem = components['schemas']['PublicSaleItem']
export type PublicSalesResponse = components['schemas']['PublicSaleListResponse']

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
): Promise<PublicSaleDetail> {
  return apiRequest<PublicSaleDetail>(`/sales/${encodeURIComponent(saleId)}/`, {
    signal,
  })
}
