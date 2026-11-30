import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'

export type Sale = components['schemas']['Sale']
export type SaleItem = components['schemas']['SaleItem']
export type SaleStatus = components['schemas']['SaleStatusEnum']
export type PaymentMethod = components['schemas']['PaymentMethodEnum']
export type SaleCreateRequest = components['schemas']['SaleCreateRequest']
export type PatchedSaleUpdateRequest = components['schemas']['PatchedSaleUpdateRequest']
export type SaleItemCreateRequest = components['schemas']['SaleItemCreateRequest']
export type PatchedSaleItemUpdateRequest = components['schemas']['PatchedSaleItemUpdateRequest']
export type StockAdjustRequest = components['schemas']['StockAdjustRequest']

export function listSellerSales(status?: SaleStatus, signal?: AbortSignal): Promise<Sale[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  return apiRequest<Sale[]>(`/seller/sales/${query}`, {
    method: 'GET',
    signal,
  })
}

export function getSellerSale(saleId: string, signal?: AbortSignal): Promise<Sale> {
  return apiRequest<Sale>(`/seller/sales/${encodeURIComponent(saleId)}/`, {
    method: 'GET',
    signal,
  })
}

export function createSellerSale(payload: SaleCreateRequest): Promise<Sale> {
  return apiRequest<Sale>('/seller/sales/', {
    method: 'POST',
    body: payload,
  })
}

export function updateSellerSale(
  saleId: string,
  payload: PatchedSaleUpdateRequest,
): Promise<Sale> {
  return apiRequest<Sale>(`/seller/sales/${encodeURIComponent(saleId)}/`, {
    method: 'PATCH',
    body: payload,
  })
}

export function publishSellerSale(saleId: string): Promise<Sale> {
  return apiRequest<Sale>(`/seller/sales/${encodeURIComponent(saleId)}/publish/`, {
    method: 'POST',
  })
}

export function cancelSellerSale(saleId: string): Promise<Sale> {
  return apiRequest<Sale>(`/seller/sales/${encodeURIComponent(saleId)}/cancel/`, {
    method: 'POST',
  })
}

export function duplicateSellerSale(saleId: string): Promise<Sale> {
  return apiRequest<Sale>(`/seller/sales/${encodeURIComponent(saleId)}/duplicate/`, {
    method: 'POST',
  })
}

export function createSaleItem(saleId: string, payload: SaleItemCreateRequest): Promise<SaleItem> {
  return apiRequest<SaleItem>(`/seller/sales/${encodeURIComponent(saleId)}/items/`, {
    method: 'POST',
    body: payload,
  })
}

export function updateSaleItem(
  saleId: string,
  itemId: string,
  payload: PatchedSaleItemUpdateRequest,
): Promise<SaleItem> {
  return apiRequest<SaleItem>(
    `/seller/sales/${encodeURIComponent(saleId)}/items/${encodeURIComponent(itemId)}/`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function deleteSaleItem(saleId: string, itemId: string): Promise<void> {
  return apiRequest<void>(
    `/seller/sales/${encodeURIComponent(saleId)}/items/${encodeURIComponent(itemId)}/`,
    {
      method: 'DELETE',
    },
  )
}

export function adjustSaleItemStock(
  saleId: string,
  itemId: string,
  delta: number,
): Promise<SaleItem> {
  return apiRequest<SaleItem>(
    `/seller/sales/${encodeURIComponent(saleId)}/items/${encodeURIComponent(itemId)}/adjust-stock/`,
    {
      method: 'POST',
      body: { delta } satisfies StockAdjustRequest,
    },
  )
}
