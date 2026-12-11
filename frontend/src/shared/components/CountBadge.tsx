import { AnimatedNumber } from './AnimatedNumber'

export interface CountBadgeProps {
  count: number
  /** Texto para lectores de pantalla, ej. "pedidos activos" → "3 pedidos activos". */
  srLabel: string
  className?: string
}

/** Contador rojo (blanco sobre #B91C1C, 6.5:1) con borde blanco. Desde 10 muestra "9+". */
export function CountBadge({ count, srLabel, className = '' }: CountBadgeProps) {
  if (count <= 0) return null

  return (
    <span
      className={`badge-bump absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-700 px-1 text-[11px] leading-none font-bold text-white ring-2 ring-surface ${className}`}
    >
      {/* El número rueda al cambiar (aparece con "pop" al pasar de 0 a 1). */}
      <span aria-hidden="true">{count > 9 ? '9+' : <AnimatedNumber value={count} />}</span>
      <span className="sr-only">
        {count} {srLabel}
      </span>
    </span>
  )
}
