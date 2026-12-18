import { useMemo, useState } from 'react'
import { Alert, Button, Skeleton } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import type { ReservationStatus } from '../../reservations/api'
import { useReservationQr } from '../api'
import { buildQrSvgModel } from '../utils/qrSvg'

export interface ReservationQrCardProps {
  reservationId: string
  status: ReservationStatus
  fallbackPublicCode?: string
}

export function ReservationQrCard({
  reservationId,
  status,
  fallbackPublicCode,
}: ReservationQrCardProps) {
  const isConfirmed = status === 'CONFIRMED'
  const qrQuery = useReservationQr(reservationId, isConfirmed)
  const [copied, setCopied] = useState(false)

  const qrPayload = qrQuery.data?.qr_payload ?? null
  const qrSvgModel = useMemo(
    () => (qrPayload ? buildQrSvgModel(qrPayload) : null),
    [qrPayload],
  )

  if (!isConfirmed) {
    return null
  }

  const displayPublicCode = qrQuery.data?.public_code ?? fallbackPublicCode ?? ''

  async function handleCopyPublicCode() {
    if (!displayPublicCode || typeof navigator === 'undefined' || !navigator.clipboard) {
      return
    }
    try {
      await navigator.clipboard.writeText(displayPublicCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  if (qrQuery.isPending) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-xs"
      >
        <span className="sr-only">Cargando código QR de retiro…</span>
        <div className="mx-auto flex max-w-xs flex-col items-center space-y-3">
          <Skeleton className="h-4 w-44 rounded-lg" />
          <Skeleton className="aspect-square w-56 max-w-full rounded-2xl" />
          <Skeleton className="h-10 w-40 rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      </div>
    )
  }

  if (qrQuery.isError || !qrSvgModel) {
    return (
      <div className="mt-4 space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <Alert variant="error" title="No pudimos cargar tu código QR">
          <p>{getErrorMessage(qrQuery.error)}</p>
          <div className="mt-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => void qrQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        </Alert>
        {displayPublicCode && (
          <p className="text-center text-xs text-ink-700">
            Mientras tanto puedes dictar tu código manual{' '}
            <strong className="font-mono text-ink-900">{displayPublicCode}</strong> al vendedor.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface p-4 text-center shadow-xs">
      <p className="text-xs font-bold uppercase tracking-wider text-ink-700">
        Código QR de entrega
      </p>
      <p className="mt-1 text-xs text-ink-500">
        Sube el brillo de tu pantalla para facilitar el escaneo.
      </p>

      {/* Contenedor blanco fijo con alto contraste y quiet-zone generosa también en modo oscuro */}
      <div
        data-qr-container="true"
        className="mx-auto mt-3 flex w-full max-w-[248px] items-center justify-center rounded-2xl border border-line bg-white p-4 shadow-xs dark:border-white/20"
      >
        <svg
          role="img"
          aria-label={`Código QR de retiro ${displayPublicCode}`}
          viewBox={`0 0 ${qrSvgModel.size} ${qrSvgModel.size}`}
          className="h-auto w-full"
          shapeRendering="crispEdges"
        >
          <rect width={qrSvgModel.size} height={qrSvgModel.size} fill="#FFFFFF" />
          <path d={qrSvgModel.pathData} fill="#000000" />
        </svg>
      </div>

      {displayPublicCode && (
        <div className="mt-3 flex flex-col items-center gap-2">
          <p className="font-mono text-2xl font-extrabold tracking-widest text-ink-900 tabular-nums">
            {displayPublicCode}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => void handleCopyPublicCode()}
          >
            {copied ? '¡Código copiado!' : 'Copiar código'}
          </Button>
          <span role="status" aria-live="polite" className="sr-only">
            {copied ? `Código ${displayPublicCode} copiado al portapapeles.` : ''}
          </span>
        </div>
      )}

      <p className="mt-3 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-xs leading-relaxed text-brand-900">
        Muestra este código al vendedor al retirar y realizar el pago.
      </p>
      <p className="mt-2 text-[11px] text-ink-500">
        {qrQuery.data?.offlineCached
          ? 'Mostrando ticket QR guardado en tu dispositivo (modo sin conexión).'
          : 'Este QR queda guardado en tu dispositivo para mostrarlo incluso sin señal en el campus.'}
      </p>
    </div>
  )
}
