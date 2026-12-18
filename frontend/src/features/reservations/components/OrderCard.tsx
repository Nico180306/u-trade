import { Link } from 'react-router-dom'
import { ChevronRightIcon, ClockIcon, MapPinIcon } from '../../../shared/components/icons'
import { formatEcuadorFriendlyRange, formatUSD } from '../../../shared/utils/format'
import { InfoRow } from '../../public-discovery/components/InfoRow'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'
import type { Reservation } from '../api'
import { describeOrderItems, describePickupDeadline } from '../orderSummary'
import { OrderStatusChip } from './OrderStatusChip'
import { PickupCodeBlock } from './PickupCodeBlock'

export interface OrderCardProps {
  reservation: Reservation
  nowMs: number
  /** El QR de este pedido está guardado en el dispositivo. */
  availableOffline?: boolean
  /** Retiro dentro de las próximas 2 horas: borde verde y etiqueta. */
  highlightSoon?: boolean
}

/** Pedido activo: el código de retiro primero, luego cuándo y dónde, y el total. */
export function OrderCard({ reservation, nowMs, availableOffline = false, highlightSoon = false }: OrderCardProps) {
  const detailHref = `/my-reservations/${reservation.id}`
  const deadline = describePickupDeadline(reservation.sale.ends_at, nowMs)

  return (
    <article
      aria-labelledby={`order-${reservation.id}-title`}
      className={[
        'rounded-3xl bg-surface p-5 shadow-soft',
        highlightSoon ? 'ring-1 ring-brand-500/30' : '',
      ].join(' ')}
    >
      {highlightSoon && (
        <p className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700">
          <span aria-hidden="true" className="live-dot h-2 w-2 rounded-full bg-brand-500" />
          Retiro próximo
        </p>
      )}

      <div className="flex items-start gap-3">
        <SellerAvatar ventureName={reservation.seller.venture_name} logoUrl={null} size="xs" />
        <div className="min-w-0 flex-1">
          <h2 id={`order-${reservation.id}-title`} className="line-clamp-2 text-[17px] leading-snug font-semibold text-ink-900">
            {reservation.sale.title}
          </h2>
          <p className="truncate text-[13px] text-ink-500">{reservation.seller.venture_name}</p>
        </div>
        <OrderStatusChip
          status={reservation.status}
          cancellationReason={reservation.cancellation_reason}
          salePhase={reservation.sale.phase}
        />
      </div>

      <p className="mt-3 line-clamp-2 text-sm text-ink-700">{describeOrderItems(reservation)}</p>

      <div className="mt-4">
        <PickupCodeBlock
          publicCode={reservation.public_code}
          qrHref={`${detailHref}#codigo-retiro`}
          availableOffline={availableOffline}
        />
      </div>

      <dl className="mt-4 space-y-2">
        <InfoRow
          variant="compact"
          icon={ClockIcon}
          label="Horario de retiro"
          value={formatEcuadorFriendlyRange(reservation.sale.starts_at, reservation.sale.ends_at, nowMs)}
          hint={deadline && <span className="font-semibold text-accent-800">{deadline}</span>}
        />
        <InfoRow variant="compact" icon={MapPinIcon} label="Lugar de retiro" value={reservation.sale.location_text} />
      </dl>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-500">Total a pagar al retirar</p>
          <p className="text-xl font-bold text-ink-900 tabular-nums">{formatUSD(reservation.total_amount_snapshot)}</p>
        </div>
        <Link
          to={detailHref}
          className="inline-flex h-11 shrink-0 items-center gap-1 rounded-2xl bg-brand-solid pr-3 pl-4 text-sm font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
        >
          Ver detalle
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </article>
  )
}
