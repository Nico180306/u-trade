import type { ComponentType, ReactNode, SVGProps } from 'react'

export interface InfoRowProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  label: string
  value: ReactNode
  /**
   * default: ícono en círculo verde de 40 px y etiqueta visible (detalle de venta).
   * compact: ícono gris de 16 px, etiqueta solo para lectores de pantalla y valor en una línea (tarjetas).
   */
  variant?: 'default' | 'compact'
  /** Línea extra bajo el valor (ej. "Retira antes de las 23:00"). */
  hint?: ReactNode
}

export function InfoRow({ icon: Icon, label, value, variant = 'default', hint }: InfoRowProps) {
  if (variant === 'compact') {
    return (
      <div className="flex min-w-0 items-start gap-2">
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
        <div className="min-w-0">
          <dt className="sr-only">{label}</dt>
          <dd className="truncate text-sm font-medium text-ink-900">{value}</dd>
          {hint && <dd className="text-[13px]">{hint}</dd>}
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-ink-500">{label}</dt>
        <dd className="text-[15px] font-semibold leading-snug text-ink-900">{value}</dd>
        {hint && <dd className="text-xs">{hint}</dd>}
      </div>
    </div>
  )
}
