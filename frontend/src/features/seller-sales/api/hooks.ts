import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client'
import {
  adjustSaleItemStock,
  cancelSellerSale,
  createSaleItem,
  createSellerSale,
  deleteSaleItem,
  duplicateSellerSale,
  getSellerSale,
  listSellerSales,
  publishSellerSale,
  updateSaleItem,
  updateSellerSale,
  type PatchedSaleItemUpdateRequest,
  type PatchedSaleUpdateRequest,
  type SaleCreateRequest,
  type SaleItemCreateRequest,
  type SaleStatus,
} from './salesApi'

export const SELLER_SALES_QUERY_KEYS = {
  root: ['seller-sales'] as const,
  list: (status?: SaleStatus) => ['seller-sales', 'list', status ?? 'ALL'] as const,
  detail: (saleId: string) => ['seller-sales', 'detail', saleId] as const,
}

function invalidateSaleQueries(queryClient: QueryClient, saleId?: string) {
  void queryClient.invalidateQueries({ queryKey: SELLER_SALES_QUERY_KEYS.root })
  if (saleId) {
    void queryClient.invalidateQueries({ queryKey: SELLER_SALES_QUERY_KEYS.detail(saleId) })
  }
}

export function useSellerSales(status?: SaleStatus, enabled = true) {
  return useQuery({
    queryKey: SELLER_SALES_QUERY_KEYS.list(status),
    queryFn: ({ signal }) => listSellerSales(status, signal),
    enabled,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        return false
      }
      return failureCount < 1
    },
  })
}

export function useSellerSale(saleId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: SELLER_SALES_QUERY_KEYS.detail(saleId ?? ''),
    queryFn: ({ signal }) => getSellerSale(saleId!, signal),
    enabled: Boolean(saleId) && enabled,
    retry: (failureCount, error) => {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403 || error.status === 404)
      ) {
        return false
      }
      return failureCount < 1
    },
  })
}

export function useCreateSellerSale() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: SaleCreateRequest) => createSellerSale(payload),
    onSuccess: (sale) => {
      queryClient.setQueryData(SELLER_SALES_QUERY_KEYS.detail(sale.id), sale)
      invalidateSaleQueries(queryClient, sale.id)
    },
  })
}

export function useUpdateSellerSale(saleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PatchedSaleUpdateRequest) => updateSellerSale(saleId, payload),
    onSuccess: (sale) => {
      queryClient.setQueryData(SELLER_SALES_QUERY_KEYS.detail(sale.id), sale)
      invalidateSaleQueries(queryClient, sale.id)
    },
  })
}

export function usePublishSellerSale() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (saleId: string) => publishSellerSale(saleId),
    onSuccess: (sale) => {
      queryClient.setQueryData(SELLER_SALES_QUERY_KEYS.detail(sale.id), sale)
      invalidateSaleQueries(queryClient, sale.id)
    },
  })
}

export function useCancelSellerSale() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (saleId: string) => cancelSellerSale(saleId),
    onSuccess: (sale) => {
      queryClient.setQueryData(SELLER_SALES_QUERY_KEYS.detail(sale.id), sale)
      invalidateSaleQueries(queryClient, sale.id)
    },
  })
}

export function useDuplicateSellerSale() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (saleId: string) => duplicateSellerSale(saleId),
    onSuccess: (clonedSale) => {
      queryClient.setQueryData(SELLER_SALES_QUERY_KEYS.detail(clonedSale.id), clonedSale)
      invalidateSaleQueries(queryClient, clonedSale.id)
    },
  })
}

export function useCreateSaleItem(saleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: SaleItemCreateRequest) => createSaleItem(saleId, payload),
    onSuccess: () => {
      invalidateSaleQueries(queryClient, saleId)
    },
  })
}

export function useUpdateSaleItem(saleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ itemId, payload }: { itemId: string; payload: PatchedSaleItemUpdateRequest }) =>
      updateSaleItem(saleId, itemId, payload),
    onSuccess: () => {
      invalidateSaleQueries(queryClient, saleId)
    },
  })
}

export function useDeleteSaleItem(saleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (itemId: string) => deleteSaleItem(saleId, itemId),
    onSuccess: () => {
      invalidateSaleQueries(queryClient, saleId)
    },
  })
}

export function useAdjustSaleItemStock(saleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ itemId, delta }: { itemId: string; delta: number }) =>
      adjustSaleItemStock(saleId, itemId, delta),
    onSuccess: () => {
      invalidateSaleQueries(queryClient, saleId)
    },
  })
}
