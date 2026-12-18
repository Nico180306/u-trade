import { Link } from 'react-router-dom'
import { useOnlineStatus } from '../hooks/useOnlineStatus'

export interface OfflineBannerProps {
  hasAuthenticatedSession?: boolean
}

export function OfflineBanner({ hasAuthenticatedSession = false }: OfflineBannerProps) {
  const isOnline = useOnlineStatus()

  if (isOnline) {
    return null
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-3">
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/55 dark:text-amber-100"
      >
        Sin conexión a internet. Puedes seguir consultando tus códigos QR guardados en{' '}
        {hasAuthenticatedSession ? (
          <Link to="/my-reservations" className="font-bold underline underline-offset-4">
            Mis pedidos
          </Link>
        ) : (
          'Mis pedidos'
        )}
        .
      </div>
    </div>
  )
}
