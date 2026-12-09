import { StoreIcon } from '../../../shared/components/icons'

export interface SellCtaProps {
  onCreateSale: () => void
}

/** Invitación a vender que llena el espacio cuando el feed tiene pocas ventas. */
export function SellCta({ onCreateSale }: SellCtaProps) {
  return (
    <section aria-labelledby="sell-cta-title" className="rounded-3xl bg-brand-50 p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
          <StoreIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id="sell-cta-title" className="text-[15px] font-semibold text-ink-900">
            ¿Tienes algo para vender?
          </h2>
          <p className="mt-0.5 text-sm text-ink-700">Publica tu venta en minutos y llega a todo el campus.</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onCreateSale}
        className="mt-4 h-11 w-full cursor-pointer rounded-2xl bg-surface text-[15px] font-semibold text-brand-700 ring-1 ring-brand-700/30 transition duration-150 hover:bg-white hover:ring-brand-700 active:scale-[0.98]"
      >
        Crear venta
      </button>
    </section>
  )
}
