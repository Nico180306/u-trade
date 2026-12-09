import { Link } from 'react-router-dom'
import { formatEcuadorFriendlyDayTime, formatUSD } from '../../../shared/utils/format'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'
import type { Reservation } from '../api'
import { OrderStatusChip } from './OrderStatusChip'

export interface OrderHistoryCardProps {
  reservation: Reservation
  nowMs: number
}

function describeWhen(reservation: Reservation, nowMs: number): string {
  const [prefix, iso] =
    reservation.status === 'DELIVERED' && reservation.delivered_at
      ? ['Entregado', reservation.delivered_at]
      : reservation.cancelled_at
        ? ['Cancelado', reservation.cancelled_at]
        : ['Venta del', reservation.sale.ends_at]
  const moment = formatEcuadorFriendlyDayTime(iso, nowMs)
  if (!moment) return ''
  const day = moment.day === 'Hoy' || moment.day === 'Mañana' ? moment.day.toLowerCase() : moment.day
  return `${prefix} ${day} · ${moment.time}`
}

/** Pedido terminado: compacto y tocable entero. */
export function OrderHistoryCard({ reservation, nowMs }: OrderHistoryCardProps) {
  const isProblem = reservation.status !== 'DELIVERED'

  return (
    <Link
      to={`/my-reservations/${reservation.id}`}
      aria-label={`Ver pedido ${reservation.sale.title} de ${reservation.seller.venture_name}`}
      className={[
        'block rounded-3xl bg-surface p-4 shadow-soft transition duration-150 active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        isProblem ? 'opacity-80' : '',
      ].join(' ')}
    >
      <div className="flex items-start gap-3">
        <SellerAvatar ventureName={reservation.seller.venture_name} logoUrl={null} size="xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-[15px] font-semibold text-ink-900">{reservation.sale.title}</p>
            <p className="shrink-0 text-[15px] font-bold text-ink-900 tabular-nums">
              {formatUSD(reservation.total_amount_snapshot)}
            </p>
          </div>
          <p className="truncate text-[13px] text-ink-500">{reservation.seller.venture_name}</p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="truncate text-xs text-ink-500">{describeWhen(reservation, nowMs)}</p>
            <OrderStatusChip status={reservation.status} cancellationReason={reservation.cancellation_reason} />
          </div>
          {reservation.status === 'DELIVERED' && reservation.can_review && (
            <p className="mt-2 text-[13px] font-semibold text-brand-700">Califica tu compra</p>
          )}
        </div>
      </div>
    </Link>
  )
}
