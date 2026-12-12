export const ECUADOR_TIME_ZONE = 'America/Guayaquil'

/** Espacio de no separación: une la hora y su día ("Mañana 12:00") para que no se partan. */
const NBSP = ' '

const usdFormatter = new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatUSD(amount: number | string): string {
  const numeric = typeof amount === 'string' ? Number(amount) : amount
  if (!Number.isFinite(numeric)) {
    return usdFormatter.format(0)
  }
  return usdFormatter.format(numeric)
}

export function formatEcuadorDateTime(
  isoUtc: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = new Date(isoUtc)
  if (Number.isNaN(date.getTime())) {
    return isoUtc
  }
  const parts = new Intl.DateTimeFormat('es-EC', {
    timeZone: ECUADOR_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
    ...options,
  }).formatToParts(date)
  // La hora nunca se parte en dos líneas ("10:00 p." / "m."): desde la hora en adelante, los espacios
  // son de no separación. La fecha sí puede partirse.
  const hourIndex = parts.findIndex((part) => part.type === 'hour')
  return parts
    .map((part, index) => (hourIndex !== -1 && index > hourIndex ? part.value.replace(/ /g, NBSP) : part.value))
    .join('')
}

export function formatEcuadorDateTimeWithSeconds(isoUtc: string): string {
  return formatEcuadorDateTime(isoUtc, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  })
}

/** Formatea una fecha UTC ISO-8601 a partes `YYYY-MM-DD` y `HH:mm` en hora de Ecuador (`UTC-5`). */
export function utcIsoToEcuadorDateTimeInputs(isoUtc: string): { date: string; time: string } {
  const parsed = new Date(isoUtc)
  if (Number.isNaN(parsed.getTime())) {
    return { date: '', time: '' }
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: ECUADOR_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })

  const parts = formatter.formatToParts(parsed)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''

  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = get('hour') === '24' ? '00' : get('hour')
  const minute = get('minute')

  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  }
}

/** Convierte una fecha (`YYYY-MM-DD`) y hora (`HH:mm`) locales de Ecuador (`UTC-5`) a UTC ISO-8601. */
export function ecuadorInputsToUtcIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    return null
  }
  const parsed = new Date(`${date}T${time}:00-05:00`)
  if (Number.isNaN(parsed.getTime())) {
    return null
  }
  return parsed.toISOString()
}

/** Formatea un rango horario legible en hora de Ecuador (`America/Guayaquil`). */
export function formatEcuadorSaleSchedule(startsAtIso: string, endsAtIso: string): string {
  const start = new Date(startsAtIso)
  const end = new Date(endsAtIso)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startsAtIso} - ${endsAtIso}`
  }

  const dateFmt = new Intl.DateTimeFormat('es-EC', {
    timeZone: ECUADOR_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  const timeFmt = new Intl.DateTimeFormat('es-EC', {
    timeZone: ECUADOR_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })

  const startDay = dateFmt.format(start)
  const endDay = dateFmt.format(end)
  const startTime = timeFmt.format(start)
  const endTime = timeFmt.format(end)

  if (startDay === endDay) {
    return `${startDay} · ${startTime}–${endTime} (UTC-5)`
  }
  return `${startDay}${NBSP}${startTime} – ${endDay}${NBSP}${endTime} (UTC-5)`
}

const ECUADOR_DAY_KEY = new Intl.DateTimeFormat('en-CA', {
  timeZone: ECUADOR_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const ECUADOR_TIME = new Intl.DateTimeFormat('es-EC', {
  timeZone: ECUADOR_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const ECUADOR_SHORT_DAY = new Intl.DateTimeFormat('es-EC', {
  timeZone: ECUADOR_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const DAY_MS = 24 * 60 * 60 * 1000

function friendlyDayLabel(dateMs: number, nowMs: number): string {
  const dayKey = ECUADOR_DAY_KEY.format(dateMs)
  if (dayKey === ECUADOR_DAY_KEY.format(nowMs)) return 'Hoy'
  if (dayKey === ECUADOR_DAY_KEY.format(nowMs + DAY_MS)) return 'Mañana'
  return ECUADOR_SHORT_DAY.format(dateMs)
}

/** "Hoy 21:27 → Mañana 23:00" o "Hoy 10:00 → 12:30" en hora de Ecuador. */
export function formatEcuadorFriendlyRange(startsAtIso: string, endsAtIso: string, nowMs: number): string {
  const startMs = Date.parse(startsAtIso)
  const endMs = Date.parse(endsAtIso)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return formatEcuadorSaleSchedule(startsAtIso, endsAtIso)
  }
  const startDay = friendlyDayLabel(startMs, nowMs)
  const endDay = friendlyDayLabel(endMs, nowMs)
  const startText = `${startDay}${NBSP}${ECUADOR_TIME.format(startMs)}`
  const endText = startDay === endDay ? ECUADOR_TIME.format(endMs) : `${endDay}${NBSP}${ECUADOR_TIME.format(endMs)}`
  return `${startText} → ${endText}`
}

/** { day: "Hoy" | "Mañana" | "mar, 8 dic", time: "23:00" } en hora de Ecuador; null si la fecha no es válida. */
export function formatEcuadorFriendlyDayTime(iso: string, nowMs: number): { day: string; time: string } | null {
  const dateMs = Date.parse(iso)
  if (!Number.isFinite(dateMs) || !Number.isFinite(nowMs)) {
    return null
  }
  return { day: friendlyDayLabel(dateMs, nowMs), time: ECUADOR_TIME.format(dateMs) }
}
