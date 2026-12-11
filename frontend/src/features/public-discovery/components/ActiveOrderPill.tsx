import { Link } from 'react-router-dom'
import { ArrowRightIcon, QrCodeIcon } from '../../../shared/components/icons'
import { AnimatePresence, m, tapSpring } from '../../../shared/lib/motion'
import { formatEcuadorFriendlyDayTime } from '../../../shared/utils/format'
import { activePickups, type PickupSource } from '../homeFeature'

export interface ActiveOrderPillProps {
  /** Pedidos del usuario; vacío sin sesión o sin datos. */
  reservations: PickupSource[]
  nowMs: number
}

const HOUR_MS = 60 * 60 * 1000

/**
 * Acceso rápido al pedido: solo aparece con al menos un retiro hoy o en las próximas 24 h.
 * Uno → detalle del pedido; varios → Mis pedidos. Con menos de 1 h: punto naranja y "Retira antes de las HH:MM".
 * Sin pedidos no deja espacio. Entra y sale con fade + 8 px (solo fade con reduced-motion).
 */
export function ActiveOrderPill({ reservations, nowMs }: ActiveOrderPillProps) {
  const pickups = activePickups(reservations, nowMs)
  const first = pickups[0]

  let content = null
  if (first) {
    const count = pickups.length
    const startsMs = Date.parse(first.sale.starts_at)
    const endsMs = Date.parse(first.sale.ends_at)
    const urgent = startsMs <= nowMs && endsMs - nowMs < HOUR_MS
    const startDay = formatEcuadorFriendlyDayTime(first.sale.starts_at, nowMs)?.day
    const when = startsMs > nowMs && startDay === 'Mañana' ? 'mañana' : 'hoy'
    const endTime = formatEcuadorFriendlyDayTime(first.sale.ends_at, nowMs)?.time
    const text = urgent && endTime ? `Retira antes de las ${endTime}` : `Tienes ${count} ${count === 1 ? 'retiro' : 'retiros'} ${when}`
    const href = count === 1 ? `/my-reservations/${first.id}` : '/my-reservations'
    const label =
      count === 1 ? `Ver tu pedido activo, retiro ${when}${urgent && endTime ? ` antes de las ${endTime}` : ''}` : `Ver tus ${count} pedidos activos`

    content = (
      <m.div
        key="active-order"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.2, delay: 0.18 } }}
        exit={{ opacity: 0, transition: { duration: 0.2 } }}
        className="mt-3"
      >
        <m.div {...tapSpring} className="inline-flex">
          {/* Área táctil de 44 px con la píldora visible de 40 px dentro. */}
          <Link
            to={href}
            aria-label={label}
            className="group -my-0.5 inline-flex min-h-11 items-center rounded-full py-0.5 focus-visible:outline-none"
          >
            <span className="inline-flex h-10 items-center gap-2 rounded-full border border-brand-800/15 bg-surface px-3.5 text-sm shadow-soft group-focus-visible:ring-2 group-focus-visible:ring-brand-700 group-focus-visible:ring-offset-2">
              {urgent ? (
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-brand-spark" />
              ) : (
                <QrCodeIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-800" />
              )}
              <span className="font-medium whitespace-nowrap text-ink-700">{text}</span>
              <span aria-hidden="true" className="text-ink-500">
                ·
              </span>
              <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-brand-800">
                <span className={urgent ? 'max-[374px]:sr-only' : ''}>Ver pedido</span>
                <ArrowRightIcon aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
            </span>
          </Link>
        </m.div>
      </m.div>
    )
  }

  return <AnimatePresence initial>{content}</AnimatePresence>
}
