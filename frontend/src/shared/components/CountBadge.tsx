export interface CountBadgeProps {
  count: number
  /** Texto para lectores de pantalla, ej. "pedidos activos" → "3 pedidos activos". */
  srLabel: string
  className?: string
}

/** Contador rojo (blanco sobre #B91C1C, 6.5:1) con borde blanco. Desde 10 muestra "9+". */
export function CountBadge({ count, srLabel, className = '' }: CountBadgeProps) {
  if (count <= 0) return null
  const display = count > 9 ? '9+' : String(count)

  return (
    <span
      // key = número: al cambiar el contador, el badge se vuelve a montar y hace "pop".
      key={count}
      className={`badge-bump absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-700 px-1 text-[11px] leading-none font-bold text-white ring-2 ring-surface ${className}`}
    >
      <span aria-hidden="true">{display}</span>
      <span className="sr-only">
        {count} {srLabel}
      </span>
    </span>
  )
}
