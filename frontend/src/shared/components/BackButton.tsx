import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { ChevronLeftIcon } from './icons'

export interface BackButtonProps {
  /** Destino si no hay historial dentro de la app (enlace directo o pestaña nueva). */
  to: string
  /** Texto visible junto al círculo cuando se usa el destino `to` (ej. "Mis pedidos"). */
  label: string
  ariaLabel: string
  /** `overlay`: píldora translúcida legible sobre una foto. */
  variant?: 'default' | 'overlay'
}

const HISTORY_LABEL = 'Volver'
const HISTORY_ARIA_LABEL = 'Volver a la página anterior'

/**
 * Vuelve según el historial; si se abrió directo, va a `to`. El texto dice siempre a dónde lleva:
 * "Volver" con historial, `label` sin él. Es un enlace real a `to` (abrir en pestaña nueva funciona).
 * Default: círculo blanco de 40 px con chevron y el texto al lado; toda la fila es tocable (≥ 44 px).
 */
export function BackButton({ to, label, ariaLabel, variant = 'default' }: BackButtonProps) {
  const { canGoBack, goBack } = useBackNavigation(to)

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    // Con modificadores o botón central, el navegador abre el enlace (pestaña o ventana nueva).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    goBack()
  }

  const text = canGoBack ? HISTORY_LABEL : label
  const accessibleName = canGoBack ? HISTORY_ARIA_LABEL : ariaLabel

  if (variant === 'overlay') {
    return (
      <Link
        to={to}
        onClick={handleClick}
        aria-label={accessibleName}
        className="inline-flex min-h-11 items-center gap-1 rounded-full bg-surface/85 py-1.5 pr-4 pl-2 text-sm font-semibold text-ink-900 shadow-soft backdrop-blur-md transition duration-150 hover:bg-surface active:scale-[0.98]"
      >
        <ChevronLeftIcon aria-hidden="true" className="h-5 w-5" />
        <span>{text}</span>
      </Link>
    )
  }

  return (
    <Link
      to={to}
      onClick={handleClick}
      aria-label={accessibleName}
      className="group -ml-1 inline-flex min-h-11 items-center gap-2 rounded-full pr-3 pl-1 transition duration-150 active:scale-[0.98]"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink-900 shadow-soft transition group-hover:bg-brand-50">
        <ChevronLeftIcon aria-hidden="true" className="h-5 w-5" />
      </span>
      <span className="text-sm font-medium text-ink-700">{text}</span>
    </Link>
  )
}
