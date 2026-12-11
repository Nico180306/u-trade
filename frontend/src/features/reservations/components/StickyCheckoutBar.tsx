import { AnimatedNumber } from '../../../shared/components/AnimatedNumber'
import { FixedPortal } from '../../../shared/components/FixedLayer'
import { ArrowRightIcon } from '../../../shared/components/icons'

export interface StickyCheckoutBarProps {
  totalAmount: number
  totalUnits: number
  actionLabel: string
  disabled: boolean
  loading: boolean
  onAction: () => void
}

export function StickyCheckoutBar({
  totalAmount,
  totalUnits,
  actionLabel,
  disabled,
  loading,
  onAction,
}: StickyCheckoutBarProps) {
  const hasSelection = totalUnits > 0

  return (
    <FixedPortal>
    <div className="fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-surface/90 pb-[env(safe-area-inset-bottom)] shadow-bar backdrop-blur-md">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
        {/* v1.0.1: el total y las unidades se anuncian al cambiar la cantidad. */}
        <div role="status" aria-live="polite" aria-atomic="true" className="min-w-0">
          <p className="font-display text-2xl font-semibold leading-tight text-ink-900">
            <AnimatedNumber value={totalAmount} format="usd" />
          </p>
          <p className="truncate text-xs text-ink-500">
            {hasSelection
              ? `${totalUnits} ${totalUnits === 1 ? 'unidad' : 'unidades'} · Pago presencial`
              : 'Sin productos seleccionados'}
          </p>
        </div>
        <button
          type="button"
          onClick={onAction}
          disabled={disabled || loading}
          aria-busy={loading || undefined}
          className="inline-flex h-[52px] shrink-0 cursor-pointer items-center gap-2 rounded-2xl bg-brand-700 px-5 text-[15px] font-semibold text-white transition duration-150 hover:bg-brand-900 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-500 disabled:active:scale-100"
        >
          {loading && (
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          )}
          {hasSelection ? actionLabel : 'Elige un producto'}
          {hasSelection && !loading && <ArrowRightIcon className="h-4 w-4" />}
        </button>
      </div>
    </div>
    </FixedPortal>
  )
}
