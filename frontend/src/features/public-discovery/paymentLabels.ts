import type { PublicPaymentMethod } from './api'

export const PAYMENT_LABELS: Record<PublicPaymentMethod, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  DEUNA: 'DeUna',
  PEIGO: 'Peigo',
}
