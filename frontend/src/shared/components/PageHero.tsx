import type { ReactNode } from 'react'
import { BrandPattern } from './BrandPattern'

export interface PageHeroProps {
  title: ReactNode
  subtitle?: ReactNode
  /** `h1` por defecto; `p` cuando la página ya tiene su propio `h1` (p. ej. pasos de un flujo). */
  titleAs?: 'h1' | 'p'
  /** `lg`: centrada y amplia (perfil). `md`: compacta, alineada a la izquierda (cabeceras de página). */
  size?: 'md' | 'lg'
  /** Avatar o ícono: encima del título en `lg`, a la izquierda en `md`. */
  leading?: ReactNode
  /** Acciones a la derecha (solo `md`). Deben usar texto blanco. */
  actions?: ReactNode
  /** Anuncia los cambios del subtítulo a lectores de pantalla (conteos que se cargan). */
  liveSubtitle?: boolean
  /** Contenido bajo el título, p. ej. `PageHeroChip`. */
  children?: ReactNode
}

/**
 * Cabecera de marca: degradado brand-900 → brand-700, patrón del logo al 8 % y estrella naranja.
 * Contraste: blanco sobre brand-700 ≈ 8.1:1 y sobre brand-900 ≈ 12:1; blanco al 85 % sigue > 6:1.
 * El patrón se enmascara lejos del texto y la estrella respeta prefers-reduced-motion (.brand-twinkle).
 */
export function PageHero({
  title,
  subtitle,
  titleAs: Title = 'h1',
  size = 'md',
  leading,
  actions,
  liveSubtitle = false,
  children,
}: PageHeroProps) {
  const isLarge = size === 'lg'
  const subtitleLiveProps = liveSubtitle ? ({ role: 'status', 'aria-live': 'polite' } as const) : {}

  return (
    <header
      className={[
        'relative isolate overflow-hidden bg-linear-to-br from-brand-900 to-brand-solid text-white shadow-soft dark:from-[#0c2e24] dark:to-[#135943]',
        isLarge ? 'rounded-3xl px-5 pt-7 pb-6 text-center' : 'rounded-2xl px-5 py-5',
      ].join(' ')}
    >
      {/* Patrón solo donde no hay texto denso: mitad superior (lg) o lado derecho (md). */}
      <div
        aria-hidden="true"
        className={
          isLarge
            ? 'absolute inset-x-0 top-0 -z-10 h-1/2 [mask-image:linear-gradient(to_bottom,black,transparent)]'
            : 'absolute inset-y-0 right-0 -z-10 w-2/3 [mask-image:linear-gradient(to_left,black,transparent)]'
        }
      >
        <BrandPattern opacity={0.08} className="text-white" />
      </div>

      {/* Estrella naranja del logo: decorativa. */}
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 24"
        className={['absolute overflow-visible', isLarge ? 'top-4 right-5 h-6 w-6' : 'top-2.5 right-3 h-4 w-4'].join(' ')}
      >
        <path
          className="brand-twinkle fill-brand-spark"
          d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z"
        />
      </svg>

      {isLarge ? (
        <div className="flex flex-col items-center">
          {leading}
          <Title
            className={[
              'max-w-full truncate font-display text-2xl leading-tight font-bold tracking-tight text-white',
              leading ? 'mt-4' : '',
            ].join(' ')}
          >
            {title}
          </Title>
          {subtitle && (
            <p className="max-w-full truncate text-sm text-white/85" {...subtitleLiveProps}>
              {subtitle}
            </p>
          )}
          {children && <div className="mt-3 flex flex-wrap justify-center gap-1.5">{children}</div>}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            {leading && <div className="shrink-0">{leading}</div>}
            <div className="min-w-0 flex-1 pr-4">
              <Title className="font-display text-[22px] leading-tight font-bold tracking-tight break-words text-white">
                {title}
              </Title>
              {subtitle && (
                <p className="mt-0.5 text-sm break-words text-white/85" {...subtitleLiveProps}>
                  {subtitle}
                </p>
              )}
            </div>
            {actions && <div className="shrink-0 self-end">{actions}</div>}
          </div>
          {children && <div className="mt-3 flex flex-wrap gap-1.5">{children}</div>}
        </>
      )}
    </header>
  )
}

/** Chip "glass": blanco al 12 % sobre el degradado; texto blanco ≥ 4.5:1. */
export function PageHeroChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white/12 px-2.5 text-xs font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm">
      {children}
    </span>
  )
}
