export type PublicSalePhase = 'UPCOMING' | 'ACTIVE'
export type PublicPaymentMethod = 'CASH' | 'TRANSFER' | 'DEUNA' | 'PEIGO'

export interface PublicSellerSummary {
  id: string
  venture_name: string
  logo_url: string | null
  avg_rating: number | string
  reviews_count: number
}

export interface PublicSaleSummary {
  id: string
  title: string
  description: string
  location_text: string
  starts_at: string
  ends_at: string
  phase: PublicSalePhase
  accepted_payment_methods: PublicPaymentMethod[]
  total_available_stock: number
  items_count: number
  min_unit_price: number | string
  cover_image_url: string | null
  seller: PublicSellerSummary
}

export interface PublicSaleItem {
  id: string
  name: string
  description: string
  unit_price: number | string
  image_url: string | null
  available_stock: number
  max_per_buyer: number
}

export interface PublicSaleDetail extends Omit<
  PublicSaleSummary,
  'total_available_stock' | 'items_count' | 'min_unit_price'
> {
  items: PublicSaleItem[]
}

export interface PublicSalesResponse {
  server_time: string
  results: PublicSaleSummary[]
}

export interface PublicSaleDetailResponse {
  server_time: string
  sale: PublicSaleDetail
}

// TODO: reemplazar estos tipos temporales por schema.d.ts
// cuando feature/public-discovery-be se integre a develop.
