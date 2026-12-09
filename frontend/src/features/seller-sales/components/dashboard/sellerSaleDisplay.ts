import { formatEcuadorFriendlyDayTime } from '../../../../shared/utils/format'
import type { PublicSalePhase } from '../../../public-discovery/api'
import { getSaleTiming } from '../../../public-discovery/saleTiming'
import type { Sale } from '../../api'

const HOUR_MS = 60 * 60 * 1000
const ECUADOR = 'America/Guayaquil'
const WEEKDAY_DATE = new Intl.DateTimeFormat('es-EC', { timeZone: ECUADOR, weekday: 'short', day: 'numeric', month: 'short' })
const TIME = new Intl.DateTimeFormat('es-EC', { timeZone: ECUADOR, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export type SaleGroup = 'LIVE' | 'DRAFT' | 'ARCHIVED'

/** Mismo criterio que el filtro de la página (En curso y próximas / Borradores / Cerradas). */
export function getSaleGroup(sale: Sale): SaleGroup {
  if (sale.status === 'DRAFT') return 'DRAFT'
  if (
    sale.status === 'PUBLISHED' &&
    (sale.phase === 'ACTIVE' || sale.phase === 'UPCOMING' || sale.phase === 'RECONCILING')
  ) {
    return 'LIVE'
  }
  return 'ARCHIVED'
}

/** Unidades de los productos activos: disponibles y ya reservadas (inicial − disponible). */
export function getSaleUnits(sale: Sale): { available: number; reserved: number } {
  return sale.items
    .filter((item) => item.is_active)
    .reduce(
      (totals, item) => ({
        available: totals.available + item.available_stock,
        reserved: totals.reserved + Math.max(0, item.initial_stock - item.available_stock),
      }),
      { available: 0, reserved: 0 },
    )
}

/**
 * Tiempo de la venta en una frase, con las mismas reglas que el feed: nunca "1d 0h";
 * segundos solo con menos de 1 hora. urgent = cierra en menos de 1 hora.
 */
export function describeSaleCountdown(sale: Sale, nowMs: number): { text: string; urgent: boolean } | null {
  if (sale.status !== 'PUBLISHED') return null
  if (sale.phase === 'RECONCILING') {
    const deadline = formatEcuadorFriendlyDayTime(new Date(Date.parse(sale.ends_at) + 2 * HOUR_MS).toISOString(), nowMs)
    return { text: deadline ? `Conciliando entregas hasta las ${deadline.time}` : 'Conciliando entregas', urgent: false }
  }
  if (sale.phase !== 'ACTIVE' && sale.phase !== 'UPCOMING') return null
  const timing = getSaleTiming(sale.phase as PublicSalePhase, sale.starts_at, sale.ends_at, nowMs)
  const text = timing.metaTime ?? timing.chipLabel
  const endsMs = Date.parse(sale.ends_at)
  const urgent = sale.phase === 'ACTIVE' && endsMs - nowMs > 0 && endsMs - nowMs < HOUR_MS
  return { text, urgent }
}

/** "Hoy hasta 23:00" (en curso) o "Mañana desde 14:00" (próxima). */
export function describeSaleSchedule(sale: Sale, nowMs: number): string {
  const upcoming = sale.phase === 'UPCOMING' || sale.status === 'DRAFT'
  const moment = formatEcuadorFriendlyDayTime(upcoming ? sale.starts_at : sale.ends_at, nowMs)
  if (!moment) return ''
  return `${moment.day} ${upcoming ? 'desde' : 'hasta'} ${moment.time}`
}

/** "vie 4 dic · 16:30–23:59" */
export function describeSaleDate(sale: Sale): string {
  const startMs = Date.parse(sale.starts_at)
  const endMs = Date.parse(sale.ends_at)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return ''
  const day = WEEKDAY_DATE.format(startMs).replace(/\./g, '').replace(',', '')
  return `${day} · ${TIME.format(startMs)}–${TIME.format(endMs)}`
}
