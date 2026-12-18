import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckIcon, CopyIcon, QrCodeIcon, WifiOffIcon } from '../../../shared/components/icons'

export interface PickupCodeBlockProps {
  publicCode: string
  /** Enlace al QR (tarjeta de Mis pedidos). */
  qrHref?: string
  /** Alternativa al enlace: botón que muestra/oculta el QR en la misma página (detalle del pedido). */
  onToggleQr?: () => void
  qrVisible?: boolean
  /** El QR está guardado en el dispositivo y funciona sin internet. */
  availableOffline?: boolean
  /** inline: fila compacta dentro de una tarjeta. hero: bloque centrado protagonista. */
  variant?: 'inline' | 'hero'
}

const COPIED_FEEDBACK_MS = 1500

function useCopyFeedback(text: string) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return { copied, copy }
}

/** El código de retiro como protagonista: grande, legible y con acceso directo al QR. */
export function PickupCodeBlock({
  publicCode,
  qrHref,
  onToggleQr,
  qrVisible = false,
  availableOffline = false,
  variant = 'inline',
}: PickupCodeBlockProps) {
  const { copied, copy } = useCopyFeedback(publicCode)

  if (variant === 'hero') {
    return (
      <div className="rounded-2xl bg-surface p-4 text-center shadow-soft">
        <p className="text-xs text-ink-500">Tu código de retiro</p>
        <p className="mt-1 font-mono text-[28px] leading-tight font-bold tracking-widest text-brand-900 tabular-nums">
          {publicCode}
        </p>
        <div className="mt-4 flex gap-2">
          {onToggleQr ? (
            <button
              type="button"
              onClick={onToggleQr}
              aria-expanded={qrVisible}
              aria-label={qrVisible ? `Ocultar QR del código ${publicCode}` : `Ver QR del código ${publicCode}`}
              className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-solid text-[15px] font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
            >
              <QrCodeIcon className="h-5 w-5" />
              {qrVisible ? 'Ocultar QR' : 'Ver QR'}
            </button>
          ) : (
            qrHref && (
              <Link
                to={qrHref}
                aria-label={`Ver QR del código ${publicCode}`}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-solid text-[15px] font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
              >
                <QrCodeIcon className="h-5 w-5" />
                Ver QR
              </Link>
            )
          )}
          <button
            type="button"
            onClick={() => void copy()}
            aria-label={copied ? 'Código copiado' : `Copiar código ${publicCode}`}
            className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98]"
          >
            {copied ? <CheckIcon className="check-pop h-5 w-5" strokeWidth={2.5} /> : <CopyIcon className="h-5 w-5" />}
            <span aria-live="polite">{copied ? '¡Copiado!' : 'Copiar'}</span>
          </button>
        </div>
        {availableOffline && (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-500">
            <WifiOffIcon aria-hidden="true" className="h-3.5 w-3.5" />
            Disponible sin conexión
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-brand-50 p-4">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs text-ink-700">
          Tu código de retiro
          {availableOffline && (
            <span title="Tu QR funciona sin conexión" className="inline-flex">
              <WifiOffIcon role="img" aria-label="Tu QR funciona sin conexión" className="h-3.5 w-3.5 text-brand-700" />
            </span>
          )}
        </p>
        <p className="mt-0.5 font-mono text-[22px] leading-tight font-bold tracking-widest text-brand-900 tabular-nums">
          {publicCode}
        </p>
        <p aria-live="polite" className="h-4 text-xs font-semibold text-brand-700">
          {copied ? '¡Copiado!' : ''}
        </p>
      </div>

      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? 'Código copiado' : `Copiar código ${publicCode}`}
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface text-brand-700 ring-1 ring-brand-700/20 transition duration-150 hover:ring-brand-700/50 active:scale-95"
      >
        {copied ? <CheckIcon className="check-pop h-5 w-5" strokeWidth={2.5} /> : <CopyIcon className="h-5 w-5" />}
      </button>
      {qrHref && (
        <Link
          to={qrHref}
          aria-label={`Ver QR del código ${publicCode}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-solid text-white shadow-soft transition duration-150 hover:bg-brand-solid-hover active:scale-95"
        >
          <QrCodeIcon className="h-5 w-5" />
        </Link>
      )}
    </div>
  )
}
