export interface NavIndicatorProps {
  /** Columna activa (0 a columns-1) o -1 si ninguna pestaña corresponde a la ruta actual. */
  activeIndex: number
  columns: number
}

/**
 * Píldora verde compartida (56×32) detrás del ícono activo. Se desliza a la columna elegida con un
 * leve sobrepaso y rebota al llegar. Mide 1/columns del ancho y solo usa transform: no cambia el grid
 * ni mueve las etiquetas.
 */
export function NavIndicator({ activeIndex, columns }: NavIndicatorProps) {
  const visible = activeIndex >= 0
  return (
    <span
      aria-hidden="true"
      className={`nav-indicator pointer-events-none absolute top-2 left-0 flex justify-center ${visible ? 'opacity-100' : 'opacity-0'}`}
      style={{ width: `${100 / columns}%`, transform: `translateX(${Math.max(activeIndex, 0) * 100}%)` }}
    >
      {/* key = columna: al cambiar de pestaña la píldora se vuelve a montar y rebota al llegar. */}
      <span key={activeIndex} className="nav-bounce block h-8 w-14 rounded-full bg-brand-100" />
    </span>
  )
}
