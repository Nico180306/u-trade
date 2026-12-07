import { useOnlineStatus } from '../hooks/useOnlineStatus'

export function OfflineBanner() {
  const isOnline = useOnlineStatus()

  if (isOnline) {
    return null
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-3">
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm leading-relaxed text-amber-900"
      >
        Sin conexión a internet. Puedes seguir consultando tus códigos QR guardados en Mis pedidos.
      </div>
    </div>
  )
}
