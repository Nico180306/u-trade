import { useEffect, useRef, useState } from 'react'

/**
 * true mientras la persona baja por la página (pasado `offsetPx`); false al subir o cerca del inicio.
 * Pensado para esconder un buscador y devolverlo al subir.
 */
export function useHideOnScroll(offsetPx = 120, tolerancePx = 6): boolean {
  const [hidden, setHidden] = useState(false)
  const lastY = useRef(0)

  useEffect(() => {
    lastY.current = window.scrollY

    function handleScroll() {
      const y = window.scrollY
      const delta = y - lastY.current
      if (y < offsetPx) {
        setHidden(false)
      } else if (delta > tolerancePx) {
        setHidden(true)
      } else if (delta < -tolerancePx) {
        setHidden(false)
      }
      if (Math.abs(delta) > tolerancePx || y < offsetPx) {
        lastY.current = y
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [offsetPx, tolerancePx])

  return hidden
}
