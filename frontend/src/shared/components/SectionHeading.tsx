import type { ReactNode } from 'react'

export interface SectionHeadingProps {
  /** Texto corto en mayúsculas sobre el título ("En tendencia"). Se escribe normal: el CSS lo pone en mayúsculas. */
  eyebrow: string
  /** Primera frase, en el color principal. */
  title: ReactNode
  /** Segunda frase en el tono apagado (titular en dos tonos). */
  mutedTitle?: ReactNode
  subtitle?: ReactNode
  /** Anuncia los cambios del subtítulo a lectores de pantalla (conteos que se cargan). */
  liveSubtitle?: boolean
  as?: 'h1' | 'h2'
  /** `dark`: sobre el degradado verde. `light`: sobre el fondo de página. */
  tone?: 'light' | 'dark'
  /** `lg`: titular de impacto (hero). `md`: título de sección. */
  size?: 'md' | 'lg'
  /** Botones a la derecha, alineados con la base del título. */
  actions?: ReactNode
  /** id del título, para `aria-labelledby` de la sección. */
  id?: string
  /** El titular parte en dos líneas: título arriba y frase apagada abajo. */
  stacked?: boolean
  className?: string
  /** Clases extra solo para el título (p. ej. reservar espacio a una imagen decorativa). */
  titleClassName?: string
}

const TONES = {
  // Menta y white/60 sobre brand-800: 7.9:1 y ≈4.2:1 (este último solo se usa en texto ≥ 22 px bold).
  dark: { eyebrow: 'text-brand-mint', line: 'bg-brand-mint', title: 'text-white', muted: 'text-white/60', sub: 'text-white/70' },
  // ink-500 sobre canvas ≈ 4.7:1: el gris apagado sigue cumpliendo AA aun en tamaños medianos.
  light: { eyebrow: 'text-brand-700', line: 'bg-brand-700', title: 'text-ink-900', muted: 'text-ink-500', sub: 'text-ink-500' },
} as const

const TITLE_SIZE = {
  lg: 'text-[28px] sm:text-[40px] lg:text-[48px]',
  md: 'text-[22px] sm:text-[28px]',
} as const

/** Eyebrow (línea de 24 px + etiqueta) y titular en dos tonos, como en las cabeceras de sección del Inicio. */
export function SectionHeading({
  eyebrow,
  title,
  mutedTitle,
  subtitle,
  liveSubtitle = false,
  as: Title = 'h2',
  tone = 'light',
  size = 'md',
  actions,
  id,
  stacked = false,
  className = '',
  titleClassName = '',
}: SectionHeadingProps) {
  const colors = TONES[tone]
  const subtitleLiveProps = liveSubtitle ? ({ role: 'status', 'aria-live': 'polite' } as const) : {}

  return (
    <div className={`flex items-end justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <p
          className={`flex items-center gap-2 text-[11px] leading-none font-bold tracking-[0.12em] uppercase ${colors.eyebrow}`}
        >
          <span aria-hidden="true" className={`h-px w-6 shrink-0 ${colors.line}`} />
          {eyebrow}
        </p>
        <Title
          id={id}
          className={`mt-2 font-display leading-[1.08] font-bold tracking-[-0.02em] text-balance ${TITLE_SIZE[size]} ${colors.title} ${titleClassName}`}
        >
          {title}
          {mutedTitle && (
            <>
              {stacked ? <br /> : ' '}
              <span className={colors.muted}>{mutedTitle}</span>
            </>
          )}
        </Title>
        {subtitle && (
          <p className={`mt-1.5 text-sm ${colors.sub}`} {...subtitleLiveProps}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  )
}
