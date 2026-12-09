import { AlertCircleIcon, CheckCircleIcon } from './icons'

export interface ToastProps {
  message: string | null
  /** success (por defecto): oscuro con check. error: rojo suave con ícono de alerta. */
  tone?: 'success' | 'error'
  /** Acción opcional dentro del aviso, ej. "Reintentar". */
  action?: { label: string; onClick: () => void }
}

/** Aviso breve sobre la barra inferior. El texto se anuncia a lectores de pantalla (aria-live). */
export function Toast({ message, tone = 'success', action }: ToastProps) {
  const isError = tone === 'error'
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 sm:bottom-6"
    >
      {message && (
        <p
          key={message}
          className={[
            'card-enter flex items-center gap-2 rounded-full py-2.5 pl-4 text-sm font-semibold shadow-soft',
            action ? 'pointer-events-auto pr-1.5' : 'pr-4',
            isError ? 'bg-feedback-error-bg text-feedback-error ring-1 ring-feedback-error/30' : 'bg-ink-900 text-white',
          ].join(' ')}
        >
          {isError ? (
            <AlertCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-mint" />
          )}
          {message}
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className={[
                'ml-1 min-h-9 cursor-pointer rounded-full px-3 text-sm font-bold',
                isError ? 'bg-surface text-feedback-error hover:bg-white' : 'bg-white/15 text-white hover:bg-white/25',
              ].join(' ')}
            >
              {action.label}
            </button>
          )}
        </p>
      )}
    </div>
  )
}
