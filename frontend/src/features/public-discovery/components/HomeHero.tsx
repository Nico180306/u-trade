import { useEffect, useState } from 'react'
import type { AuthModalTab } from '../../auth/components/AuthModal'
import { QrCodeIcon } from '../../../shared/components/icons'
import type { PickupSource } from '../homeFeature'
import { ActiveOrderPill } from './ActiveOrderPill'
import { GreetingHeader, type GreetingCounts } from './GreetingHeader'

export interface ActiveSellerSaleShortcut {
  id: string
  title: string
  phase: 'ACTIVE' | 'RECONCILING'
}

export interface HomeHeroProps {
  /** `null` = sin sesión. */
  fullName: string | null
  /** true cuando se confirmó que es visitante sin sesión (no durante carga inicial). */
  isGuest?: boolean
  onOpenAuth?: (tab: AuthModalTab) => void
  counts: GreetingCounts | null
  /** Pedidos del usuario (vacío sin sesión): alimentan solo el acceso rápido al retiro. */
  reservations: PickupSource[]
  /** Si el usuario es vendedor con una venta en curso o conciliando, muestra atajo sutil de 1 toque al escáner QR. */
  activeSellerSale?: ActiveSellerSaleShortcut | null
  onOpenSellerQr?: () => void
  nowMs: number
  isLoading: boolean
}

/** true pasados 120 px de scroll (para desvanecer el saludo). */
function useScrolledPast(offsetPx = 120): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    function onScroll() {
      setPast(window.scrollY > offsetPx)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [offsetPx])
  return past
}

/**
 * Zona superior del Inicio: saludo tipográfico y, según corresponda, accesos claros para invitado,
 * píldora de retiro próximo o atajo rápido de QR para vendedor con venta activa.
 */
export function HomeHero({
  fullName,
  isGuest = false,
  onOpenAuth,
  counts,
  reservations,
  activeSellerSale = null,
  onOpenSellerQr,
  nowMs,
  isLoading,
}: HomeHeroProps) {
  const scrolledPast = useScrolledPast()

  return (
    <section
      aria-label="Saludo"
      className={`transition duration-200 ease-out motion-reduce:transition-opacity ${scrolledPast ? '-translate-y-2 opacity-0' : 'translate-y-0 opacity-100'}`}
    >
      <GreetingHeader fullName={fullName} counts={counts} isLoading={isLoading} nowMs={nowMs} />

      {isGuest && onOpenAuth && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-2xl bg-brand-700 px-4 text-sm font-semibold text-white transition duration-150 hover:bg-brand-900 active:scale-[0.98]"
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('register')}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-2xl bg-surface px-4 text-sm font-semibold text-brand-700 ring-1 ring-brand-700/25 shadow-soft transition duration-150 hover:bg-brand-50 active:scale-[0.98]"
          >
            Crear cuenta
          </button>
        </div>
      )}

      <ActiveOrderPill reservations={reservations} nowMs={nowMs} />

      {activeSellerSale && onOpenSellerQr && (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={onOpenSellerQr}
            aria-label={`Escanear QR para tu venta activa ${activeSellerSale.title}`}
            className="group -my-0.5 inline-flex min-h-11 max-w-full cursor-pointer items-center rounded-full py-0.5 focus-visible:outline-none"
          >
            <span className="inline-flex h-10 max-w-full items-center gap-2 rounded-full border border-brand-700/20 bg-surface px-3.5 text-sm shadow-soft transition duration-150 group-hover:bg-brand-50 group-focus-visible:ring-2 group-focus-visible:ring-brand-700 group-focus-visible:ring-offset-2 group-active:scale-[0.98]">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${activeSellerSale.phase === 'ACTIVE' ? 'live-dot bg-feedback-success' : 'bg-accent-500'}`}
              />
              <span className="truncate font-medium text-ink-700">
                {activeSellerSale.phase === 'ACTIVE' ? 'Tu venta activa' : 'En conciliación'}
              </span>
              <span aria-hidden="true" className="text-ink-500">
                ·
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-brand-700">
                <QrCodeIcon aria-hidden="true" className="h-4 w-4" />
                Escanear QR
              </span>
            </span>
          </button>
        </div>
      )}
    </section>
  )
}
