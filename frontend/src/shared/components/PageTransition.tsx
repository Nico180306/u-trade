import { useState, type ReactNode } from 'react'
import { useMatches } from 'react-router-dom'
import { fadeOnly, fadeSlide, m, motionFeaturesReady, useReducedMotion } from '../lib/motion'

/**
 * Entrada de página: fade + subida de 10 px (solo fade de 100 ms con reduce-motion).
 * La clave es el id de la ruta, no el pathname: `/sales/1 → /sales/2` no re-monta la página.
 * Va dentro de <main id="main-content">, que no cambia (skip link y foco intactos).
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const matches = useMatches()
  const routeId = matches[matches.length - 1]?.id ?? 'root'
  return <RouteEnter key={routeId}>{children}</RouteEnter>
}

function RouteEnter({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion()
  // Protección de la carga diferida: si las features aún no llegaron (primera carga),
  // la página se muestra tal cual, sin animar, en vez de quedar con opacidad 0.
  const [canAnimate] = useState(motionFeaturesReady)

  return (
    <m.div variants={reduceMotion ? fadeOnly : fadeSlide} initial={canAnimate ? 'hidden' : false} animate="visible">
      {children}
    </m.div>
  )
}
