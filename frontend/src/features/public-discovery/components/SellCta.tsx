import { BrandPattern } from '../../../shared/components'
import { ArrowRightIcon } from '../../../shared/components/icons'

export interface SellCtaProps {
  onCreateSale: () => void
  /** Quien ya vende ve "Publica tu próxima venta" + "Nueva venta". */
  isSeller?: boolean
}

/** Estrella de 4 puntas del logo (decorativa). */
function LogoStar({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
      <path d="M50 0C54 34 66 46 100 50C66 54 54 66 50 100C46 66 34 54 0 50C34 46 46 34 50 0Z" fill="currentColor" />
    </svg>
  )
}

/**
 * Banner final del Inicio: verde profundo, patrón del logo y estrella naranja recortada a la derecha.
 * Contraste: blanco ≈ 12:1 y blanco al 75 % > 7:1 sobre brand-950.
 */
export function SellCta({ onCreateSale, isSeller = false }: SellCtaProps) {
  return (
    <section
      aria-labelledby="sell-cta-title"
      className="relative isolate overflow-hidden rounded-3xl bg-linear-to-br from-brand-950 to-brand-800 p-5 pr-24 text-white dark:from-[#0b2b21] dark:to-[#134c3a]"
    >
      <div
        aria-hidden="true"
        className="absolute top-0 right-0 -z-10 h-full w-1/2 [mask-image:linear-gradient(to_left,black,transparent)]"
      >
        <BrandPattern opacity={0.08} tileSize={56} className="text-white" />
      </div>
      <LogoStar className="absolute top-1/2 -right-10 -z-10 h-32 w-32 -translate-y-1/2 text-brand-spark/90" />

      <h2 id="sell-cta-title" className="font-display text-[22px] leading-tight font-bold tracking-[-0.02em]">
        {isSeller ? 'Publica tu próxima venta' : '¿Tienes algo para vender?'}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-white/75">
        {isSeller ? 'Tus clientes del campus te esperan.' : 'Llega a todo el campus. Cobras en persona al entregar.'}
      </p>
      <button
        type="button"
        onClick={onCreateSale}
        className="mt-4 inline-flex h-11 cursor-pointer items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-[15px] font-semibold text-[#0f3d2e] transition duration-150 hover:bg-[#eef8f4] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f3d2e]"
      >
        {isSeller ? 'Nueva venta' : 'Empezar a vender'}
        <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0f3d2e] text-white">
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </span>
      </button>
    </section>
  )
}
