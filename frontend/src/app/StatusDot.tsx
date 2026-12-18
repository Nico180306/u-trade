import { Link } from 'react-router-dom'
import { useOnlineStatus } from '../shared/hooks/useOnlineStatus'

/**
 * Punto de estado en la cabecera (reemplaza el texto "Estado"): menta = conectado, ámbar = sin conexión.
 * Sigue llevando a la página de estado; área táctil de 44 px y texto accesible.
 */
export function StatusDot() {
  const isOnline = useOnlineStatus()
  const label = isOnline ? 'Estado del sistema: conectado' : 'Estado del sistema: sin conexión'

  return (
    <Link
      to="/bootstrap-check"
      aria-label={label}
      title={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
    >
      <span
        aria-hidden="true"
        className={`h-2.5 w-2.5 rounded-full ring-2 ring-surface ${isOnline ? 'bg-brand-mint' : 'bg-accent-500'}`}
      />
    </Link>
  )
}
