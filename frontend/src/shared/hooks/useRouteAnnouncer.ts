import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

const APP_SUFFIX = ' · U-Trade'
/** Se anuncia cuando el título lleva este tiempo sin cambiar (la página pasa de "cargando" a su nombre). */
const TITLE_SETTLE_MS = 300
/** Si los datos tardan más, se anuncia el título que haya en ese momento. */
const MAX_WAIT_MS = 2000
const BUSY_RECHECK_MS = 150

function pageTitle(): string {
  const title = document.title
  return title.endsWith(APP_SUFFIX) ? title.slice(0, -APP_SUFFIX.length) : title
}

/**
 * Al cambiar de pantalla (solo cambios de pathname; no en la carga inicial ni con ?query o #hash):
 * mueve el foco a #main-content sin desplazar la página (el scroll lo maneja ScrollRestoration) y
 * devuelve el título de la página nueva, una sola vez, para una región aria-live.
 */
export function useRouteAnnouncer(): string {
  const { pathname } = useLocation()
  const previousPathname = useRef(pathname)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname

    const frame = window.requestAnimationFrame(() => {
      document.getElementById('main-content')?.focus({ preventScroll: true })
    })

    // Anuncia cuando el título lleva un momento sin cambiar y la pantalla ya no está cargando
    // (sus skeletons marcan aria-busy): así se oye "Galletas…" y no "Detalle de venta".
    const deadline = Date.now() + MAX_WAIT_MS
    let settleTimer = 0
    const finish = () => {
      observer.disconnect()
      window.clearTimeout(settleTimer)
      window.clearTimeout(maxTimer)
      setAnnouncement(pageTitle())
    }
    const tryAnnounce = () => {
      const stillLoading = document.querySelector('#main-content [aria-busy="true"]') !== null
      if (stillLoading && Date.now() < deadline) {
        settleTimer = window.setTimeout(tryAnnounce, BUSY_RECHECK_MS)
        return
      }
      finish()
    }
    const restartSettle = () => {
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(tryAnnounce, TITLE_SETTLE_MS)
    }
    const observer = new MutationObserver(restartSettle)
    const titleElement = document.querySelector('title')
    if (titleElement) observer.observe(titleElement, { childList: true, characterData: true, subtree: true })
    restartSettle()
    const maxTimer = window.setTimeout(finish, MAX_WAIT_MS)

    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      window.clearTimeout(settleTimer)
      window.clearTimeout(maxTimer)
    }
  }, [pathname])

  return announcement
}
