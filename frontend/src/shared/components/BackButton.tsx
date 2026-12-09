import { Link } from 'react-router-dom'
import { ChevronLeftIcon } from './icons'

export interface BackButtonProps {
  to: string
  /** Texto visible junto al círculo (ej. "Mis pedidos"). */
  label: string
  ariaLabel: string
}

/** Círculo blanco de 40 px con chevron y el destino al lado; toda la fila es tocable (≥44 px). */
export function BackButton({ to, label, ariaLabel }: BackButtonProps) {
  return (
    <Link
      to={to}
      aria-label={ariaLabel}
      className="group -ml-1 inline-flex min-h-11 items-center gap-2 rounded-full pr-3 pl-1 transition duration-150 active:scale-[0.98]"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink-900 shadow-soft transition group-hover:bg-brand-50">
        <ChevronLeftIcon className="h-5 w-5" />
      </span>
      <span className="text-sm font-medium text-ink-700">{label}</span>
    </Link>
  )
}
