import { formatEcuadorFriendlyDayTime } from '../../shared/utils/format'
import type { PublicSalePhase } from './api'

export type SaleTimingTone = 'live' | 'urgent' | 'soon' | 'ended'

export interface SaleTiming {
  tone: SaleTimingTone
  /** Texto del chip sobre la foto (estado + tiempo). */
  chipLabel: string
  /** Tiempo para la fila de metadatos; null cuando el chip ya lo dice. */
  metaTime: string | null
}

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** "5h 12m"; con menos de una hora, "12m 05s". Nunca "1d 0h". */
function formatShortDuration(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return hours > 0 ? `${hours}h ${minutes}m` : `${pad2(minutes)}m ${pad2(seconds)}s`
}

/** "hoy 18:00", "mañana 18:00" o "el mié, 10 dic 18:00" para usar a mitad de frase. */
function inlineDayTime(iso: string, nowMs: number): string | null {
  const moment = formatEcuadorFriendlyDayTime(iso, nowMs)
  if (!moment) return null
  const day = moment.day === 'Hoy' || moment.day === 'Mañana' ? moment.day.toLowerCase() : `el ${moment.day}`
  return `${day} ${moment.time}`
}

/**
 * Cómo se describe el tiempo de una venta en la tarjeta del feed.
 * - En curso, faltan más de 24 h: chip "En curso" y la fila dice cuándo cierra
 *   ("Cierra mañana 23:00" entre 24 y 48 h, "Cierra en 3 días" con más de 48 h).
 * - En curso, faltan menos de 24 h: chip ámbar "Cierra en 5h 12m" (segundos con menos de 1 h).
 * - Próxima: chip ámbar "Empieza mañana 18:00" ("Empieza en 12m 05s" si falta menos de 1 h).
 * - Cerrada o en conciliación: chip gris "Finalizada".
 */
export function getSaleTiming(
  phase: PublicSalePhase,
  startsAtIso: string,
  endsAtIso: string,
  nowMs: number,
): SaleTiming {
  const startsMs = Date.parse(startsAtIso)
  const endsMs = Date.parse(endsAtIso)

  if (phase === 'UPCOMING' && Number.isFinite(startsMs)) {
    const untilStart = startsMs - nowMs
    if (untilStart > 0) {
      const label =
        untilStart < HOUR_MS
          ? `Empieza en ${formatShortDuration(untilStart)}`
          : `Empieza ${inlineDayTime(startsAtIso, nowMs) ?? 'pronto'}`
      return { tone: 'soon', chipLabel: label, metaTime: null }
    }
    // Ya llegó la hora de inicio: se trata como en curso hasta que el servidor actualice la fase.
  }

  if ((phase === 'ACTIVE' || phase === 'UPCOMING') && Number.isFinite(endsMs)) {
    const untilEnd = endsMs - nowMs
    if (untilEnd <= 0) {
      return { tone: 'ended', chipLabel: 'Finalizada', metaTime: null }
    }
    if (untilEnd < DAY_MS) {
      return { tone: 'urgent', chipLabel: `Cierra en ${formatShortDuration(untilEnd)}`, metaTime: null }
    }
    const metaTime =
      untilEnd > 2 * DAY_MS
        ? `Cierra en ${Math.floor(untilEnd / DAY_MS)} días`
        : `Cierra ${inlineDayTime(endsAtIso, nowMs) ?? 'mañana'}`
    return { tone: 'live', chipLabel: 'En curso', metaTime }
  }

  return { tone: 'ended', chipLabel: 'Finalizada', metaTime: null }
}
