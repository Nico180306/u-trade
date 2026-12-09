import type { ComponentType, SVGProps } from 'react'

export interface MetaLineItem {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  text: string
  /** Texto para lectores de pantalla (ej. "Lugar: "). */
  srLabel?: string
}

export interface MetaLineProps {
  items: MetaLineItem[]
}

/** Una sola línea de metadatos en gris. El primer dato se recorta si no cabe; el resto se mantiene completo. */
export function MetaLine({ items }: MetaLineProps) {
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-500">
      {items.map(({ icon: Icon, text, srLabel }, index) => (
        <span key={text} className={`flex items-center gap-1 ${index === 0 ? 'min-w-0' : 'shrink-0'}`}>
          {index > 0 && (
            <span aria-hidden="true" className="mr-0.5 text-ink-500/60">
              ·
            </span>
          )}
          <Icon className="h-3.5 w-3.5 shrink-0" />
          {srLabel && <span className="sr-only">{srLabel}</span>}
          <span className={index === 0 ? 'truncate' : 'whitespace-nowrap'}>{text}</span>
        </span>
      ))}
    </p>
  )
}
