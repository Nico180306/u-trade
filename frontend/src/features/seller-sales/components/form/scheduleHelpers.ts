import { ecuadorInputsToUtcIso, utcIsoToEcuadorDateTimeInputs } from '../../../../shared/utils/format'

const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * HOUR_MS
const CLOSE_FMT = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Fecha de hoy (o de mañana) en Ecuador, en el formato del input date (AAAA-MM-DD). */
export function ecuadorDateInput(nowMs: number, daysFromToday = 0): string {
  return utcIsoToEcuadorDateTimeInputs(new Date(nowMs + daysFromToday * DAY_MS).toISOString()).date
}

/** Suma horas a una fecha/hora de Ecuador y devuelve los valores para los inputs (misma conversión que el formulario). */
export function addHoursToInputs(date: string, time: string, hours: number): { date: string; time: string } | null {
  const iso = ecuadorInputsToUtcIso(date, time)
  if (!iso) return null
  return utcIsoToEcuadorDateTimeInputs(new Date(Date.parse(iso) + hours * HOUR_MS).toISOString())
}

/** "1 día y 1 h", "2 h", "45 min" */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.round(ms / MINUTE_MS)
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = totalMinutes % 60
  const parts: string[] = []
  if (days) parts.push(`${days} ${days === 1 ? 'día' : 'días'}`)
  if (hours) parts.push(`${hours} h`)
  if (minutes && !days) parts.push(`${minutes} min`)
  if (parts.length === 0) return '0 min'
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0]
}

/** "mié 9 dic, 23:00" */
export function formatCloseMoment(iso: string): string {
  const parts = CLOSE_FMT.formatToParts(new Date(iso))
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value.replace('.', '') ?? ''
  return `${get('weekday')} ${get('day')} ${get('month')}, ${get('hour')}:${get('minute')}`
}
