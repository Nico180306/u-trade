import { formatWaitDuration } from '../utils/errorMessages'

export interface ResendButtonProps {
  onResend: () => void
  /** Segundos que faltan para poder reenviar; 0 = disponible. */
  remainingSeconds: number
  loading?: boolean
  label?: string
}

/** Botón ghost de reenvío con cuenta regresiva. */
export function ResendButton({ onResend, remainingSeconds, loading = false, label = 'Reenviar código' }: ResendButtonProps) {
  const isWaiting = remainingSeconds > 0
  return (
    <button
      type="button"
      onClick={onResend}
      disabled={isWaiting || loading}
      aria-busy={loading || undefined}
      className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:text-ink-500 disabled:hover:bg-transparent"
    >
      {loading && (
        <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {loading ? 'Enviando...' : isWaiting ? `${label} en ${formatWaitDuration(remainingSeconds)}` : label}
    </button>
  )
}
