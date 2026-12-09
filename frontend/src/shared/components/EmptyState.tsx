import type { ReactNode } from 'react'
import { WalkingStudent } from './WalkingStudent'

export interface EmptyStateProps {
  title: string
  description?: ReactNode
  actions?: ReactNode
  size?: 'md' | 'sm'
}

export function EmptyState({ title, description, actions, size = 'md' }: EmptyStateProps) {
  const isSmall = size === 'sm'

  return (
    <section className={['flex flex-col items-center text-center', isSmall ? 'py-6' : 'py-10'].join(' ')}>
      <div aria-hidden="true" className="flex flex-col items-center">
        <WalkingStudent className={isSmall ? 'h-16 w-auto' : 'h-24 w-auto'} />
        <span className={['walker-ground -mt-1 h-1 rounded-full', isSmall ? 'w-16' : 'w-24'].join(' ')} />
      </div>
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
