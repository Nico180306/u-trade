import { formatEcuadorFriendlyDayTime } from '../../shared/utils/format'
import type { Reservation } from './api'

const HOUR_MS = 60 * 60 * 1000

/** "2 productos: 2× Ramo de rosas, Ramo de útiles"; desde el tercer producto, "+1 más". */
export function describeOrderItems(reservation: Reservation): string {
  if (reservation.items.length === 0) {
    return 'Sin productos'
  }
  const units = reservation.items.reduce((sum, line) => sum + line.quantity, 0)
  const names = reservation.items
    .slice(0, 2)
    .map((line) => (line.quantity > 1 ? `${line.quantity}× ${line.item_name_snapshot}` : line.item_name_snapshot))
    .join(', ')
  const extra = reservation.items.length > 2 ? ` +${reservation.items.length - 2} más` : ''
  return `${units} ${units === 1 ? 'producto' : 'productos'}: ${names}${extra}`
}

/** "Retira antes de las 23:00" cuando faltan menos de 24 h para el cierre; si no, null. */
export function describePickupDeadline(endsAtIso: string, nowMs: number): string | null {
  const endsMs = Date.parse(endsAtIso)
  if (!Number.isFinite(endsMs)) return null
  const remaining = endsMs - nowMs
  if (remaining <= 0 || remaining >= 24 * HOUR_MS) return null
  const moment = formatEcuadorFriendlyDayTime(endsAtIso, nowMs)
  if (!moment) return null
  return moment.day === 'Hoy' ? `Retira antes de las ${moment.time}` : `Retira antes de mañana a las ${moment.time}`
}

/**
 * Retiro próximo: la venta cierra dentro de las próximas 2 horas, o todavía no empieza y abre dentro de 2 horas.
 * Una venta en curso que dura varios días no cuenta: ahí no hay apuro.
 */
export function isPickupSoon(reservation: Reservation, nowMs: number): boolean {
  if (reservation.status !== 'CONFIRMED') return false
  const startsMs = Date.parse(reservation.sale.starts_at)
  const endsMs = Date.parse(reservation.sale.ends_at)
  if (!(endsMs > nowMs)) return false
  const closesSoon = endsMs - nowMs <= 2 * HOUR_MS
  const opensSoon = startsMs > nowMs && startsMs - nowMs <= 2 * HOUR_MS
  return closesSoon || opensSoon
}
