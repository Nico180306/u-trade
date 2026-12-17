import type { ReactNode } from 'react'
import { LazyMotion, loadMotionFeatures, MotionConfig } from '../lib/motion'

/**
 * Carga perezosa de motion: domAnimation (sin layout/drag) llega en un chunk aparte tras el primer render.
 * `strict` obliga a usar `m.*` (desde src/shared/lib/motion) en vez de `motion.*`.
 * `reducedMotion="user"` desactiva transforms si el sistema pide menos movimiento.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  )
}
