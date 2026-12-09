export interface OrdersHeaderProps {
  title: string
  subtitle?: string
}

/** Título de página directo sobre el fondo, sin tarjeta. */
export function OrdersHeader({ title, subtitle }: OrdersHeaderProps) {
  return (
    <header>
      <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">{title}</h1>
      {subtitle && <p className="mt-0.5 text-[13px] text-ink-500">{subtitle}</p>}
    </header>
  )
}
