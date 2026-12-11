/**
 * Único punto de entrada a `motion/react`: las pantallas importan desde aquí, no desde la librería.
 * Solo se animan transform y opacity. `MotionConfig reducedMotion="user"` (MotionProvider) anula
 * los transforms si el sistema pide menos movimiento; las variantes reducidas cubren el resto.
 */
import type { Transition, Variants } from 'motion/react'

export { AnimatePresence, LazyMotion, m, MotionConfig, useReducedMotion } from 'motion/react'

let featuresReady = false

/** Carga diferida de domAnimation (chunk aparte); se usa en `<LazyMotion features={…}>`. */
export function loadMotionFeatures() {
  return import('./motionFeatures').then((mod) => {
    featuresReady = true
    return mod.default
  })
}

/**
 * true cuando domAnimation ya cargó. Mientras no, un `m.*` con `initial="hidden"` se quedaría
 * invisible (opacidad 0) hasta que llegue el chunk: por eso no se anima hasta entonces.
 */
export function motionFeaturesReady() {
  return featuresReady
}
export type { Transition, Variants }

const EASE_OUT: Transition['ease'] = [0.22, 1, 0.36, 1]

/** Entrada estándar: aparece y sube 10 px en 200 ms. */
export const fadeSlide: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } },
}

/** Versión para prefers-reduced-motion: solo opacidad, 100 ms. */
export const fadeOnly: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.1, ease: 'linear' } },
}

const STAGGER_STEP_S = 0.06
const STAGGER_MAX_ITEMS = 5

/** Contenedor que escalona a sus hijos 60 ms (los hijos usan `fadeSlide`). */
export const stagger: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: STAGGER_STEP_S } },
}

/** Retraso escalonado manual con tope de 5 ítems (para listas largas). */
export function staggerDelay(index: number): number {
  return Math.min(index, STAGGER_MAX_ITEMS) * STAGGER_STEP_S
}

/** Respuesta táctil al presionar: `<m.button {...tapSpring}>`. */
export const tapSpring = {
  whileTap: { scale: 0.97 },
  transition: { type: 'spring', stiffness: 500, damping: 30 },
} as const
