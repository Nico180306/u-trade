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

export interface ShortTiming {
  tone: SaleTimingTone
  /** Texto del chip ("Empieza 18:00", "Cierra en 3 h", "En curso"). Sin ceros ni segundos. */
  label: string
  /** Versión mínima para tarjetas angostas ("En 2 h", "Mañana", "3 h"). */
  compactLabel: string
  /** Frase completa para aria-label y tooltip ("Empieza hoy a las 18:00"). */
  fullLabel: string
  /** Faltan menos de 24 h para el cierre de una venta en curso. */
  closingSoon: boolean
}

function hoursOrMinutes(ms: number): string {
  if (ms < HOUR_MS) return `${Math.max(1, Math.ceil(ms / MINUTE_MS))} min`
  return `${Math.floor(ms / HOUR_MS)} h`
}

/**
 * Tiempo corto para los chips del Inicio: nunca "00h 00m" ni segundos, para que no se corte
 * en tarjetas de ~150 px. `fullLabel` conserva la frase completa para lectores de pantalla.
 */
export function getShortTiming(
  phase: PublicSalePhase,
  startsAtIso: string,
  endsAtIso: string,
  nowMs: number,
): ShortTiming {
  const startsMs = Date.parse(startsAtIso)
  const endsMs = Date.parse(endsAtIso)

  if (phase === 'UPCOMING' && Number.isFinite(startsMs) && startsMs > nowMs) {
    const untilStart = startsMs - nowMs
    const moment = formatEcuadorFriendlyDayTime(startsAtIso, nowMs)
    const day = moment?.day ?? ''
    const time = moment?.time ?? ''
    const isToday = day === 'Hoy'
    const isTomorrow = day === 'Mañana'
    const shortDay = isTomorrow ? 'mañana' : day.split(',')[0].toLowerCase()
    const label = untilStart < HOUR_MS ? `Empieza en ${hoursOrMinutes(untilStart)}` : isToday ? `Empieza ${time}` : `Empieza ${shortDay}`
    const compactLabel = untilStart < DAY_MS ? `En ${hoursOrMinutes(untilStart)}` : isTomorrow ? 'Mañana' : shortDay
    const fullLabel = isToday
      ? `Empieza hoy a las ${time}`
      : isTomorrow
        ? `Empieza mañana a las ${time}`
        : `Empieza el ${day} a las ${time}`
    return { tone: 'soon', label, compactLabel, fullLabel, closingSoon: false }
  }

  if ((phase === 'ACTIVE' || phase === 'UPCOMING') && Number.isFinite(endsMs) && endsMs > nowMs) {
    const untilEnd = endsMs - nowMs
    if (untilEnd < DAY_MS) {
      const left = hoursOrMinutes(untilEnd)
      const endTime = formatEcuadorFriendlyDayTime(endsAtIso, nowMs)?.time
      return {
        tone: 'urgent',
        label: `Cierra en ${left}`,
        compactLabel: `Cierra ${left}`,
        fullLabel: endTime ? `En curso, cierra a las ${endTime} (en ${left})` : `En curso, cierra en ${left}`,
        closingSoon: true,
      }
    }
    return { tone: 'live', label: 'En curso', compactLabel: 'En curso', fullLabel: 'Venta en curso', closingSoon: false }
  }

  return { tone: 'ended', label: 'Finalizada', compactLabel: 'Finalizada', fullLabel: 'Venta finalizada', closingSoon: false }
}
