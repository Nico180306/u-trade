const ECUADOR_TIME_ZONE = 'America/Guayaquil'

const SHORT_DATE = new Intl.DateTimeFormat('es-EC', { timeZone: ECUADOR_TIME_ZONE, day: 'numeric', month: 'short' })
const MONTH_YEAR = new Intl.DateTimeFormat('es-EC', { timeZone: ECUADOR_TIME_ZONE, month: 'short', year: 'numeric' })

/** "4 dic" */
export function formatShortDate(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN
  return Number.isFinite(ms) ? SHORT_DATE.format(ms).replace('.', '') : ''
}

/** "dic 2026" */
export function formatMonthYear(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN
  return Number.isFinite(ms) ? MONTH_YEAR.format(ms).replace('.', '').replace(' de ', ' ') : ''
}
