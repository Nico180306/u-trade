import { useEffect, useState } from 'react'

export type SpinnerSize = 'sm' | 'md' | 'lg'

export interface SpinnerProps {
  size?: SpinnerSize
  /**
   * Texto para lectores de pantalla (por defecto "Cargando…").
   * `null` = decorativo: sin role ni texto, para cuando el contenedor ya anuncia la espera
   * (un botón con aria-busy y su propio texto, o un aviso con role="status").
   */
  label?: string | null
  /** No se muestra si la espera dura menos que esto: evita parpadeos en respuestas rápidas. */
  delayMs?: number
  className?: string
}

const SIZE_CLASSES: Record<SpinnerSize, string> = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
  lg: 'h-8 w-8 border-[3px]',
}

/**
 * Indicador de espera para acciones del usuario. Hereda el color del texto (currentColor).
 * Primera carga de contenido = Skeleton; recarga en segundo plano = TopProgressBar.
 * Con reduce-motion gira más lento en vez de desaparecer: sigue indicando que algo pasa.
 */
export function Spinner({ size = 'md', label = 'Cargando…', delayMs = 0, className = '' }: SpinnerProps) {
  const [visible, setVisible] = useState(delayMs <= 0)

  useEffect(() => {
    if (delayMs <= 0) return
    const timer = window.setTimeout(() => setVisible(true), delayMs)
    return () => window.clearTimeout(timer)
  }, [delayMs])

  if (!visible) return null

  const ring = (
    <span
      aria-hidden="true"
      className={[
        'inline-block shrink-0 animate-spin rounded-full border-current border-t-transparent motion-reduce:[animation-duration:1.6s]',
        SIZE_CLASSES[size],
        label === null ? className : '',
      ]
        .filter(Boolean)
        .join(' ')}
    />
  )

  if (label === null) return ring

  return (
    <span role="status" className={['inline-flex', className].filter(Boolean).join(' ')}>
      {ring}
      <span className="sr-only">{label}</span>
    </span>
  )
}
