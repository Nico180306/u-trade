import { useAutoAnimate } from '@formkit/auto-animate/react'

/**
 * Único wrapper de @formkit/auto-animate: anima altas, bajas y reordenamientos de los hijos
 * directos del elemento con el ref. Respeta prefers-reduced-motion (no anima).
 * No combinar con motion sobre los mismos elementos.
 */
export function useListAnimation<T extends HTMLElement>() {
  const [ref] = useAutoAnimate<T>({ duration: 200, easing: 'ease-out' })
  return ref
}
