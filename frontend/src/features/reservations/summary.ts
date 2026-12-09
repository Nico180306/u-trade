import type { PublicSaleDetail } from './api'

type PaymentMethod = PublicSaleDetail['accepted_payment_methods'][number]

export const RESERVATION_STEPS = ['Elegir', 'Confirmar', 'Retirar y pagar', 'Entregado'] as const

const PAYMENT_IN_SENTENCE: Record<PaymentMethod, string> = {
  CASH: 'efectivo',
  TRANSFER: 'transferencia',
  DEUNA: 'DeUna',
  PEIGO: 'Peigo',
}

const andFormatter = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' })
const orFormatter = new Intl.ListFormat('es', { style: 'long', type: 'disjunction' })

export function describeReservedItems(lines: ReadonlyArray<{ name: string; quantity: number }>): string {
  return andFormatter.format(lines.map((line) => `${line.quantity} ${line.name}`))
}

export function describePaymentAtPickup(methods: readonly PaymentMethod[]): string {
  if (methods.length === 0) return 'Acuerdas el pago directamente con quien vende al retirar.'
  return `Pagas en ${orFormatter.format(methods.map((method) => PAYMENT_IN_SENTENCE[method]))} directamente a quien vende al retirar.`
}
