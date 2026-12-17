import NumberFlow, { type Format } from '@number-flow/react'
import { formatUSD } from '../utils/format'

export type AnimatedNumberFormat = 'usd' | 'integer' | 'percent'

export interface AnimatedNumberProps {
  /** Número o decimal en texto (como llegan los montos de la API). */
  value: number | string
  /** usd: $ con 2 decimales (es-EC) · integer: entero · percent: 0.25 → 25 %. */
  format?: AnimatedNumberFormat
  className?: string
}

const LOCALE = 'es-EC'

const FORMATS: Record<AnimatedNumberFormat, Format> = {
  usd: { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 },
  integer: { maximumFractionDigits: 0 },
  percent: { style: 'percent', maximumFractionDigits: 0 },
}

const percentFormatter = new Intl.NumberFormat(LOCALE, FORMATS.percent)
const integerFormatter = new Intl.NumberFormat(LOCALE, FORMATS.integer)

function toText(value: number, format: AnimatedNumberFormat): string {
  if (format === 'usd') return formatUSD(value)
  if (format === 'percent') return percentFormatter.format(value)
  return integerFormatter.format(value)
}

/**
 * Número que rueda al cambiar (NumberFlow). Los dígitos animados se ocultan a lectores de pantalla
 * y se lee el valor final en texto, así funciona dentro de regiones aria-live.
 * NumberFlow respeta prefers-reduced-motion por defecto (cambia sin animar).
 */
export function AnimatedNumber({ value, format = 'integer', className = '' }: AnimatedNumberProps) {
  const numeric = typeof value === 'string' ? Number(value) : value
  const safe = Number.isFinite(numeric) ? numeric : 0

  return (
    <span className={`tabular-nums ${className}`}>
      <NumberFlow aria-hidden="true" value={safe} locales={LOCALE} format={FORMATS[format]} />
      <span className="sr-only">{toText(safe, format)}</span>
    </span>
  )
}
