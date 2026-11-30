export const ECUADOR_TIME_ZONE = 'America/Guayaquil'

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
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: ECUADOR_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
    ...options,
  }).format(date)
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
  return `${startDay} ${startTime} – ${endDay} ${endTime} (UTC-5)`
}
