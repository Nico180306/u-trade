import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDeviceHasSignedIn } from '../../auth/authDeviceHint'
import type { AuthModalTab } from '../../auth/components/AuthModal'
import { QrCodeIcon } from '../../../shared/components/icons'
import type { PickupSource } from '../homeFeature'
import { ActiveOrderPill } from './ActiveOrderPill'
import { GreetingHeader, type GreetingCounts } from './GreetingHeader'

export interface ActiveSellerSaleShortcut {
  id: string
  title: string
  phase: 'ACTIVE' | 'RECONCILING'
  pendingReservationsCount?: number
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
  /** Si el usuario es vendedor con una venta en curso o conciliando, muestra atajo de reservas y escáner QR. */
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

const PRIMARY_GUEST_BTN =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-2xl bg-brand-solid px-4 text-sm font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]'
const SECONDARY_GUEST_BTN =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-2xl bg-surface px-4 text-sm font-semibold text-brand-700 ring-1 ring-brand-700/25 shadow-soft transition duration-150 hover:bg-brand-50 active:scale-[0.98]'

/**
 * Zona superior del Inicio: saludo tipográfico y, según corresponda, accesos claros para invitado,
 * píldora de retiro próximo o atajo rápido de reservas y QR para vendedor con venta activa.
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
  const hasSignedIn = useDeviceHasSignedIn()
  const pendingCount = activeSellerSale?.pendingReservationsCount ?? 0

  return (
    <section
      aria-label="Saludo"
      className={`transition duration-200 ease-out motion-reduce:transition-opacity ${scrolledPast ? '-translate-y-2 opacity-0' : 'translate-y-0 opacity-100'}`}
    >
      <GreetingHeader fullName={fullName} counts={counts} isLoading={isLoading} nowMs={nowMs} />

      {isGuest && onOpenAuth && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {hasSignedIn ? (
            <>
              <button type="button" onClick={() => onOpenAuth('login')} className={PRIMARY_GUEST_BTN}>
                Iniciar sesión
              </button>
              <button type="button" onClick={() => onOpenAuth('register')} className={SECONDARY_GUEST_BTN}>
                Crear cuenta
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => onOpenAuth('register')} className={PRIMARY_GUEST_BTN}>
                Crear cuenta
              </button>
              <button type="button" onClick={() => onOpenAuth('login')} className={SECONDARY_GUEST_BTN}>
                Iniciar sesión
              </button>
            </>
          )}
        </div>
      )}

      <ActiveOrderPill reservations={reservations} nowMs={nowMs} />

      {activeSellerSale && onOpenSellerQr && (
        <div className="mt-2.5">
          <div className="inline-flex max-w-full items-center rounded-full border border-brand-700/20 bg-surface shadow-soft">
            <Link
              to={`/seller/sales/${activeSellerSale.id}?tab=reservations`}
              aria-label={
                pendingCount > 0
                  ? `Ver ${pendingCount} ${pendingCount === 1 ? 'reserva' : 'reservas'} por entregar en ${activeSellerSale.title}`
                  : `Gestionar tu venta ${activeSellerSale.title}`
              }
              className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-l-full py-1.5 pr-2.5 pl-3 text-[13px] font-medium text-ink-900 transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700 sm:gap-2 sm:pl-3.5 sm:text-sm"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${activeSellerSale.phase === 'ACTIVE' ? 'live-dot bg-feedback-success' : 'bg-accent-500'}`}
              />
              <span className="truncate">
                {pendingCount > 0
                  ? `Tu venta · ${pendingCount} ${pendingCount === 1 ? 'reserva' : 'reservas'} por entregar`
                  : activeSellerSale.phase === 'ACTIVE'
                    ? 'Tu venta activa'
                    : 'En conciliación'}
              </span>
            </Link>
            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line" />
            <button
              type="button"
              onClick={onOpenSellerQr}
              aria-label={`Escanear QR para tu venta ${activeSellerSale.title}`}
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-r-full py-1.5 pr-3 pl-2.5 text-[13px] font-semibold whitespace-nowrap text-brand-700 transition-colors hover:bg-brand-50 active:scale-[0.98] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700 sm:pr-3.5 sm:text-sm"
            >
              <QrCodeIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              Escanear QR
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
