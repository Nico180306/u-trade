import type { ReactNode } from 'react'
import { BrandPattern } from './BrandPattern'
import { WalkingStudent } from './WalkingStudent'

export type EmptyStateTone = 'mint' | 'peach' | 'green'

export interface EmptyStateProps {
  title: string
  description?: ReactNode
  actions?: ReactNode
  size?: 'md' | 'sm'
  /** Fondo de marca por pantalla con un detalle del patrón del logo. Sin él, va sobre el fondo de la página. */
  tone?: EmptyStateTone
  /** Reemplaza al estudiante caminando (p. ej. un ícono propio de la pantalla). Decorativa. */
  illustration?: ReactNode
}

const TONES: Record<EmptyStateTone, { bg: string; pattern: string }> = {
  mint: { bg: 'bg-empty-mint', pattern: 'text-brand-500' },
  peach: { bg: 'bg-empty-peach', pattern: 'text-brand-spark' },
  green: { bg: 'bg-empty-green', pattern: 'text-brand-700' },
}

export function EmptyState({ title, description, actions, size = 'md', tone, illustration }: EmptyStateProps) {
  const isSmall = size === 'sm'
  const toneStyle = tone ? TONES[tone] : null

  return (
    <section
      className={[
        'flex flex-col items-center text-center',
        isSmall ? 'py-6' : 'py-10',
        toneStyle ? `relative isolate overflow-hidden rounded-3xl px-5 ${toneStyle.bg}` : '',
      ].join(' ')}
    >
      {toneStyle && (
        // Detalle del patrón solo en la esquina superior derecha, lejos del texto.
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 -z-10 h-32 w-44 [mask-image:radial-gradient(circle_at_top_right,black,transparent_70%)]"
        >
          <BrandPattern opacity={0.22} tileSize={56} className={toneStyle.pattern} />
        </div>
      )}
      {illustration ? (
        <div aria-hidden="true" className="flex flex-col items-center">
          {illustration}
        </div>
      ) : (
        <div aria-hidden="true" className="flex flex-col items-center">
          <WalkingStudent className={isSmall ? 'h-16 w-auto' : 'h-24 w-auto'} />
          <span className={['walker-ground -mt-1 h-1 rounded-full', isSmall ? 'w-16' : 'w-24'].join(' ')} />
        </div>
      )}
      <h2
        className={[
          'mt-4 font-display font-semibold text-balance text-ink-900',
          isSmall ? 'text-base' : 'text-lg',
        ].join(' ')}
      >
        {title}
      </h2>
      {description && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-700">{description}</p>}
      {actions && <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">{actions}</div>}
    </section>
  )
}
