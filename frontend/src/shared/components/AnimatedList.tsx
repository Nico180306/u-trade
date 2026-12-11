import type { ReactNode } from 'react'
import { useListAnimation } from '../hooks/useListAnimation'

export interface AnimatedListProps {
  as?: 'ul' | 'ol' | 'div'
  className?: string
  children: ReactNode
}

/** Contenedor con auto-animate, para usar dentro de `.map()` donde no se puede llamar un hook. */
export function AnimatedList({ as = 'ul', className, children }: AnimatedListProps) {
  const ref = useListAnimation<HTMLElement>()
  const Tag = as
  return (
    <Tag ref={ref} className={className}>
      {children}
    </Tag>
  )
}
