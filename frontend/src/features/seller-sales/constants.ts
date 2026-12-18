import type { BadgeVariant } from '../../shared/components'
import type { PaymentMethod, Sale } from './api'

export interface PaymentMethodOption {
  value: PaymentMethod
  label: string
}

export const PAYMENT_METHOD_OPTIONS: readonly PaymentMethodOption[] = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
  { value: 'DEUNA', label: 'DeUna' },
  { value: 'PEIGO', label: 'Peigo' },
]

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  DEUNA: 'DeUna',
  PEIGO: 'Peigo',
}

export function formatPaymentMethods(methods: readonly PaymentMethod[]): string {
  return methods.map((method) => PAYMENT_LABELS[method] ?? method).join(' · ')
}

export interface SalePhaseBadgeMeta {
  label: string
  variant: BadgeVariant
  dotClass: string
  description: string
}

export function getSalePhaseBadgeMeta(
  sale: Pick<Sale, 'status' | 'phase'>,
): SalePhaseBadgeMeta {
  if (sale.status === 'DRAFT') {
    return {
      label: 'Borrador',
      variant: 'warning',
      dotClass: 'bg-amber-600 dark:bg-amber-400',
      description: 'Solo visible para ti. Agrega al menos un producto antes de publicar.',
    }
  }

  if (sale.status === 'CANCELLED') {
    return {
      label: 'Cancelada',
      variant: 'danger',
      dotClass: 'bg-rose-600 dark:bg-rose-400',
      description: 'Esta venta fue cancelada y ya no admite cambios ni reservas.',
    }
  }

  switch (sale.phase) {
    case 'UPCOMING':
      return {
        label: 'Próxima',
        variant: 'info',
        dotClass: 'bg-phase-upcoming',
        description: 'Publicada. Visible para compradores y abierta a reservas anticipadas.',
      }
    case 'ACTIVE':
      return {
        label: 'En curso',
        variant: 'success',
        dotClass: 'bg-phase-active',
        description: 'Venta activa en campus. Puedes ajustar stock con +1, +5 o −1.',
      }
    case 'RECONCILING':
      return {
        label: 'Conciliación (2 h)',
        variant: 'warning',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
        description:
          'Cerrada al público. Ventana de 2 horas para conciliar entregas antes del cierre final.',
      }
    default:
      return {
        label: 'Cerrada',
        variant: 'neutral',
        dotClass: 'bg-ink-500',
        description: 'Venta finalizada en solo lectura. Puedes duplicarla para una nueva edición.',
      }
  }
}

export function isSaleEditable(sale: Pick<Sale, 'status' | 'phase'>): boolean {
  if (sale.status === 'CANCELLED') {
    return false
  }
  return sale.phase !== 'RECONCILING' && sale.phase !== 'CLOSED'
}

export function isSaleStockAdjustable(sale: Pick<Sale, 'status' | 'phase'>): boolean {
  return sale.status === 'PUBLISHED' && (sale.phase === 'UPCOMING' || sale.phase === 'ACTIVE')
}

export function isSaleCancellable(sale: Pick<Sale, 'status' | 'phase'>): boolean {
  if (sale.status === 'CANCELLED') {
    return false
  }
  if (sale.status === 'PUBLISHED' && (sale.phase === 'RECONCILING' || sale.phase === 'CLOSED')) {
    return false
  }
  return true
}

export function getCountdownTargetForSale(
  sale: Pick<Sale, 'status' | 'phase' | 'starts_at' | 'ends_at'>,
): { targetIso: string; prefix: string; expiredLabel: string } | null {
  if (sale.status !== 'PUBLISHED') {
    return null
  }
  if (sale.phase === 'UPCOMING') {
    return {
      targetIso: sale.starts_at,
      prefix: 'Empieza en ',
      expiredLabel: 'Iniciando…',
    }
  }
  if (sale.phase === 'ACTIVE') {
    return {
      targetIso: sale.ends_at,
      prefix: 'Cierra en ',
      expiredLabel: 'En conciliación',
    }
  }
  if (sale.phase === 'RECONCILING') {
    const endsMs = Date.parse(sale.ends_at)
    if (Number.isFinite(endsMs)) {
      return {
        targetIso: new Date(endsMs + 2 * 60 * 60 * 1000).toISOString(),
        prefix: 'Cierre definitivo en ',
        expiredLabel: 'Cerrada',
      }
    }
  }
  return null
}

export function getStockSummaryText(sale: Pick<Sale, 'items'>): {
  label: string
  tone: 'available' | 'low' | 'empty'
} {
  const activeItems = sale.items.filter((item) => item.is_active)
  if (activeItems.length === 0) {
    return { label: 'Sin productos activos', tone: 'empty' }
  }
  const totalAvailable = activeItems.reduce((sum, item) => sum + item.available_stock, 0)
  if (totalAvailable <= 0) {
    return { label: 'Agotado · 0 unidades', tone: 'empty' }
  }
  if (totalAvailable <= 3) {
    return {
      label: `${totalAvailable} ${totalAvailable === 1 ? 'unidad' : 'unidades'} · Stock bajo`,
      tone: 'low',
    }
  }
  return {
    label: `${totalAvailable} unidades disponibles`,
    tone: 'available',
  }
}

export function getItemStockMeta(availableStock: number): {
  label: string
  badgeVariant: BadgeVariant
} {
  if (availableStock <= 0) {
    return { label: 'Agotado · 0 disponibles', badgeVariant: 'neutral' }
  }
  if (availableStock <= 3) {
    return { label: `Quedan ${availableStock} · Stock bajo`, badgeVariant: 'warning' }
  }
  return { label: `${availableStock} disponibles`, badgeVariant: 'success' }
}
