import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export interface BackNavigation {
  /** true si se llegó a esta pantalla navegando dentro de la app (hay a dónde volver). */
  canGoBack: boolean
  goBack: () => void
}

/**
 * "Volver" según el historial, como en una app nativa. Si la pantalla se abrió directo (enlace
 * compartido, pestaña nueva, PWA recién abierta), sube al `fallback` reemplazando la entrada: así el
 * botón atrás del sistema no regresa a la misma pantalla.
 */
export function useBackNavigation(fallback: string): BackNavigation {
  const location = useLocation()
  const navigate = useNavigate()
  // React Router asigna la clave 'default' a la primera entrada de la sesión de la app.
  const canGoBack = location.key !== 'default'

  const goBack = useCallback(() => {
    if (canGoBack) {
      navigate(-1)
    } else {
      navigate(fallback, { replace: true })
    }
  }, [canGoBack, fallback, navigate])

  return { canGoBack, goBack }
}
