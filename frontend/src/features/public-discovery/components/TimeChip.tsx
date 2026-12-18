import type { ComponentType, SVGProps } from 'react'
import type { ShortTiming } from '../saleTiming'

export interface TimeChipProps {
  timing: ShortTiming
  /** `compact`: tarjetas de 2 columnas (~150 px), texto mínimo. */
  size?: 'compact' | 'regular'
  /** Reemplaza el estado por un aviso destacado (p. ej. "Cierra pronto" con llama). */
  override?: { label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; iconClassName: string }
  className?: string
}

const DOT: Record<ShortTiming['tone'], string> = {
  live: 'live-dot bg-brand-mint',
  urgent: 'bg-brand-spark',
  soon: 'bg-accent-500',
  ended: 'bg-ink-500',
}

/**
 * Único chip glass sobre la foto. Nunca se corta: texto corto, `whitespace-nowrap` y el ancho máximo
 * lo pone la tarjeta (deja libre el corazón). El texto completo va en aria-label y title.
 */
export function TimeChip({ timing, size = 'regular', override, className = '' }: TimeChipProps) {
  const text = override?.label ?? (size === 'compact' ? timing.compactLabel : timing.label)
  const isSoon = timing.tone === 'soon' && !override
  const Icon = override?.icon

  return (
    <span
      role="img"
      aria-label={override ? `${override.label}. ${timing.fullLabel}` : timing.fullLabel}
      title={timing.fullLabel}
      className={[
        'inline-flex min-w-0 items-center gap-1 rounded-full font-semibold whitespace-nowrap shadow-xs backdrop-blur-md',
        size === 'compact' ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-xs',
        isSoon ? 'bg-accent-100/95 text-accent-800' : 'bg-surface/90 text-ink-900 dark:ring-1 dark:ring-line/60',
        className,
      ].join(' ')}
    >
      {Icon ? (
        <Icon aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${override.iconClassName}`} />
      ) : (
        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[timing.tone]}`} />
      )}
      <span className="truncate tabular-nums">{text}</span>
    </span>
  )
}
