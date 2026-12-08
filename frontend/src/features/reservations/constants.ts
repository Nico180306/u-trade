import type { BadgeVariant } from '../../shared/components'
import type { PaymentMethod, ReservationSale, ReservationStatus } from './api'

export const MAX_ACTIVE_RESERVATIONS_PER_BUYER = 5
export const RELEASE_REASON_MAX_LENGTH = 500
export const RECONCILIATION_WINDOW_HOURS = 2

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  DEUNA: 'DeUna',
  PEIGO: 'Peigo',
}

export function formatReservationPaymentMethods(methods: readonly PaymentMethod[]): string {
  return methods.map((method) => PAYMENT_METHOD_LABELS[method] ?? method).join(' · ')
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  return PAYMENT_METHOD_LABELS[method] ?? method
}

export interface ReservationStatusDisplay {
  label: string
  variant: BadgeVariant
  description: string
  /** Motivo textual explícito a mostrar (ej. motivo de liberación del vendedor). */
  reasonText: string | null
  /** Indica explícitamente al usuario que no genera strike cuando aplica. */
  noStrikeNotice: boolean
}

export function getReservationStatusDisplay(
  status: ReservationStatus,
  cancellationReason: string,
  audience: 'buyer' | 'seller' = 'buyer',
): ReservationStatusDisplay {
  const trimmedReason = cancellationReason.trim()

  switch (status) {
    case 'CONFIRMED':
      return {
        label: 'Confirmada',
        variant: 'info',
        description:
          audience === 'buyer'
            ? 'Tu stock está apartado. Acércate al punto de entrega en el horario indicado y paga en persona.'
            : 'Pedido vigente pendiente de retiro presencial.',
        reasonText: null,
        noStrikeNotice: false,
      }
    case 'DELIVERED':
      return {
        label: 'Entregada',
        variant: 'success',
        description:
          audience === 'buyer'
            ? 'Retiro confirmado por el vendedor.'
            : 'Entrega confirmada presencialmente.',
        reasonText: null,
        noStrikeNotice: false,
      }
    case 'CANCELLED_BY_BUYER':
      if (trimmedReason === 'ACCOUNT_DELETED') {
        return {
          label: 'Cancelada',
          variant: 'neutral',
          description: 'Esta reserva fue cancelada.',
          reasonText: null,
          noStrikeNotice: false,
        }
      }
      return {
        label: audience === 'buyer' ? 'Cancelada por ti' : 'Cancelada por el comprador',
        variant: 'neutral',
        description:
          audience === 'buyer'
            ? 'Cancelaste tu reserva dentro del plazo libre. El stock regresó a la venta y no genera strike.'
            : 'El comprador canceló su reserva dentro del plazo permitido. El stock se devolvió automáticamente.',
        reasonText: null,
        noStrikeNotice: true,
      }
    case 'CANCELLED_BY_SELLER':
      if (trimmedReason === 'SALE_CANCELLED') {
        return {
          label: 'Venta cancelada',
          variant: 'warning',
          description:
            audience === 'buyer'
              ? 'El vendedor canceló esta venta. Esta cancelación no genera strike en tu cuenta.'
              : 'Reserva cancelada automáticamente al cancelar la venta (sin strike para el comprador).',
          reasonText: null,
          noStrikeNotice: true,
        }
      }
      return {
        label: 'Liberada por el vendedor',
        variant: 'warning',
        description:
          audience === 'buyer'
            ? 'El vendedor liberó el stock de esta reserva. Esta acción no genera strike en tu cuenta.'
            : 'Stock liberado durante la venta activa. Esta acción no genera strike al comprador.',
        reasonText: trimmedReason || null,
        noStrikeNotice: true,
      }
    case 'NO_SHOW':
      return {
        label: 'No retirada (No-Show)',
        variant: 'danger',
        description:
          audience === 'buyer'
            ? 'No se registró la entrega antes del cierre de conciliación (2 horas tras finalizar la venta).'
            : 'El sistema marcó automáticamente esta reserva como no retirada al cerrar la ventana de conciliación.',
        reasonText: null,
        noStrikeNotice: false,
      }
  }
}

export function getPublicItemStockMeta(availableStock: number): {
  label: string
  variant: BadgeVariant
} {
  if (availableStock <= 0) {
    return { label: 'Agotado · 0 disponibles', variant: 'neutral' }
  }
  if (availableStock <= 3) {
    return {
      label: `Stock bajo · ${availableStock} ${availableStock === 1 ? 'unidad' : 'unidades'}`,
      variant: 'warning',
    }
  }
  return { label: `Disponible · ${availableStock} unidades`, variant: 'success' }
}

export function getReservationSaleCountdownMeta(
  sale: Pick<ReservationSale, 'status' | 'phase' | 'starts_at' | 'ends_at'>,
): { targetIso: string; prefix: string; expiredLabel: string } | null {
  if (sale.status !== 'PUBLISHED') {
    return null
  }
  if (sale.phase === 'UPCOMING') {
    return {
      targetIso: sale.starts_at,
      prefix: 'Empieza en ',
      expiredLabel: 'En curso',
    }
  }
  if (sale.phase === 'ACTIVE') {
    return {
      targetIso: sale.ends_at,
      prefix: 'Venta cierra en ',
      expiredLabel: 'En conciliación',
    }
  }
  if (sale.phase === 'RECONCILING') {
    const endsMs = Date.parse(sale.ends_at)
    if (Number.isFinite(endsMs)) {
      return {
        targetIso: new Date(endsMs + RECONCILIATION_WINDOW_HOURS * 60 * 60 * 1000).toISOString(),
        prefix: 'Conciliación cierra en ',
        expiredLabel: 'Cerrada',
      }
    }
  }
  return null
}

export function calculateLineSubtotal(unitPrice: string, quantity: number): number {
  const numeric = Number(unitPrice)
  if (!Number.isFinite(numeric) || !Number.isFinite(quantity)) {
    return 0
  }
  return Math.round(numeric * quantity * 100) / 100
}

export function formatTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '')
  return `tel:${cleaned}`
}

export function formatWhatsAppHref(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10 && digits.startsWith('0')) {
    return `https://wa.me/593${digits.slice(1)}`
  }
  return `https://wa.me/${digits}`
}

/** Genera un UUID v4 usando `crypto.randomUUID()` con fallback seguro a `getRandomValues`. */
export function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`
}
