import { Link } from 'react-router-dom'
import { ArrowRightIcon, StoreIcon } from '../../../../shared/components/icons'

export interface SellCtaCardProps {
  isUisekVerified: boolean
}

/** Invitación a vender (solo si todavía no es vendedor). Usa el mismo destino que antes: /become-seller. */
export function SellCtaCard({ isUisekVerified }: SellCtaCardProps) {
  return (
    <section aria-labelledby="sell-cta-heading" className="rounded-3xl bg-linear-to-b from-brand-50 to-surface p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-solid text-white">
          <StoreIcon aria-hidden="true" className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h2 id="sell-cta-heading" className="text-[17px] font-semibold text-ink-900">
            Vende en tu campus
          </h2>
          <p className="mt-0.5 text-sm text-ink-500">Verifica tu correo @uisek.edu.ec y publica tu primera venta.</p>
        </div>
      </div>
      <p className="mt-4 flex items-center justify-between gap-2 text-sm text-ink-700">
        Correo UISEK
        <span
          className={`inline-flex h-7 items-center rounded-full px-2.5 text-xs font-semibold ${isUisekVerified ? 'bg-brand-50 text-brand-700' : 'bg-canvas text-ink-700 ring-1 ring-line'}`}
        >
          {isUisekVerified ? 'Verificado' : 'No vinculado'}
        </span>
      </p>
      <Link
        to="/become-seller"
        className="mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-solid text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
      >
        Quiero vender
        <ArrowRightIcon aria-hidden="true" className="h-5 w-5" />
      </Link>
    </section>
  )
}
