import { useId } from 'react'

export interface BrandPatternProps {
  /** Opacidad del patrón completo (0–1). Por defecto 8 %. */
  opacity?: number
  /** Lado del mosaico en px. */
  tileSize?: number
  /** Color vía `text-*` (usa currentColor) y posición/tamaño extra. */
  className?: string
}

/** Estrella de 4 puntas del logo, centrada en (cx, cy) con radio r. */
function starPath(cx: number, cy: number, r: number) {
  const k = r * 0.18
  return [
    `M${cx} ${cy - r}`,
    `C${cx + k} ${cy - k} ${cx + k} ${cy - k} ${cx + r} ${cy}`,
    `C${cx + k} ${cy + k} ${cx + k} ${cy + k} ${cx} ${cy + r}`,
    `C${cx - k} ${cy + k} ${cx - k} ${cy + k} ${cx - r} ${cy}`,
    `C${cx - k} ${cy - k} ${cx - k} ${cy - k} ${cx} ${cy - r}Z`,
  ].join(' ')
}

/**
 * Patrón de marca: la "sonrisa" de la U y la estrella de 4 puntas del logo, en mosaico.
 * Puramente decorativo (aria-hidden) y sin animación; se coloca dentro de un contenedor `relative`.
 */
export function BrandPattern({ opacity = 0.08, tileSize = 72, className = 'text-white' }: BrandPatternProps) {
  const id = useId()
  const patternId = `brand-pattern-${id.replace(/:/g, '')}`

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
      style={{ opacity }}
    >
      <defs>
        <pattern id={patternId} width={tileSize} height={tileSize} patternUnits="userSpaceOnUse" viewBox="0 0 72 72">
          {/* Sonrisa */}
          <path d="M8 26 Q20 40 32 26" fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
          <path d="M44 62 Q56 76 68 62" fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
          {/* Estrellas */}
          <path d={starPath(54, 16, 9)} fill="currentColor" />
          <path d={starPath(18, 54, 6)} fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  )
}
