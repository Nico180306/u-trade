import { Link } from 'react-router-dom'
import { ChevronRightIcon, ClockIcon, MapPinIcon, PackageIcon, QrCodeIcon } from '../../../../shared/components/icons'
import { useServerClock } from '../../../../shared/hooks/useServerClock'
import type { Sale } from '../../api'
import { getSalePhaseBadgeMeta } from '../../constants'
import { SaleActionsMenu } from './SaleActionsMenu'
import { describeSaleCountdown, describeSaleSchedule, getSaleUnits } from './sellerSaleDisplay'

export interface ActiveSaleCardProps {
  sale: Sale
  serverTime: string | null
  /** Reservas confirmadas pendientes de entrega en esta venta. */
  pendingReservationsCount?: number
  onDuplicate: () => void
  duplicating: boolean
  duplicateDisabled: boolean
  /** Atajo directo de 1 toque al escáner QR cuando la venta está en curso o en conciliación. */
  onScanQr?: () => void
}

const LOW_STOCK = 5
const MAX_THUMBS = 3

/** Venta en curso, próxima o en conciliación: destacada, con lo que el vendedor necesita de un vistazo. */
export function ActiveSaleCard({
  sale,
  serverTime,
  pendingReservationsCount = 0,
  onDuplicate,
  duplicating,
  duplicateDisabled,
  onScanQr,
}: ActiveSaleCardProps) {
  const { nowMs } = useServerClock(serverTime, 1000)
  const badge = getSalePhaseBadgeMeta(sale)
  const countdown = describeSaleCountdown(sale, nowMs)
  const schedule = describeSaleSchedule(sale, nowMs)
  const { available } = getSaleUnits(sale)
  const activeItems = [...sale.items].filter((item) => item.is_active).sort((a, b) => a.display_order - b.display_order)
  const thumbs = activeItems.slice(0, MAX_THUMBS)
  const extra = activeItems.length - thumbs.length
  const isLive = sale.phase === 'ACTIVE'
  const canScanQr = Boolean(onScanQr) && sale.status === 'PUBLISHED' && (sale.phase === 'ACTIVE' || sale.phase === 'RECONCILING')

  const stockText =
    available <= 0 ? 'Agotado' : available <= LOW_STOCK ? `Quedan ${available}` : `${available} disponibles`
  const stockClass = available <= 0 ? 'text-ink-700' : available <= LOW_STOCK ? 'text-accent-800' : 'text-brand-700'

  return (
    <article
      aria-labelledby={`sale-${sale.id}-title`}
      className={`rounded-3xl bg-surface p-5 shadow-soft ${isLive ? 'ring-1 ring-brand-500/30' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-50 px-2.5 text-xs font-semibold text-brand-700">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${isLive ? 'live-dot bg-feedback-success' : 'bg-star'}`} />
          {badge.label}
        </span>
        <SaleActionsMenu
          saleId={sale.id}
          saleTitle={sale.title}
          isPublished={sale.status === 'PUBLISHED'}
          onDuplicate={onDuplicate}
          duplicating={duplicating}
          disabled={duplicateDisabled}
        />
      </div>

      <h3 id={`sale-${sale.id}-title`} className="mt-2 font-display text-xl leading-tight font-bold text-ink-900">
        {sale.title}
      </h3>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {countdown && (
          <p
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold tabular-nums ${countdown.urgent ? 'bg-accent-100 text-accent-800' : 'bg-canvas text-ink-700'}`}
          >
            <ClockIcon aria-hidden="true" className="h-3.5 w-3.5" />
            {countdown.text}
          </p>
        )}
        {pendingReservationsCount > 0 && (
          <Link
            to={`/seller/sales/${sale.id}?tab=reservations`}
            className="inline-flex min-h-8 items-center gap-1 rounded-full bg-accent-100 px-3 text-xs font-bold text-accent-800 ring-1 ring-accent-500/30 transition-colors hover:bg-accent-100/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <span>
              {pendingReservationsCount}{' '}
              {pendingReservationsCount === 1 ? 'reserva pendiente' : 'reservas pendientes'}
            </span>
            <ChevronRightIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          </Link>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div className="flex items-center gap-2">
          <PackageIcon aria-hidden="true" className={`h-4 w-4 shrink-0 ${stockClass}`} />
          <dt className="sr-only">Stock</dt>
          <dd className={`text-sm font-semibold ${stockClass}`}>{stockText}</dd>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <ClockIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-500" />
          <dt className="sr-only">Horario</dt>
          <dd className="truncate text-sm font-medium text-ink-900">{schedule}</dd>
        </div>
      </dl>
      <p className="mt-2 flex min-w-0 items-center gap-2 text-[13px] text-ink-500">
        <MapPinIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="truncate">{sale.location_text}</span>
      </p>

      {thumbs.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-2">
            {thumbs.map((item) =>
              item.image_url ? (
                <img
                  key={item.id}
                  src={item.image_url}
                  alt=""
                  loading="lazy"
                  className="h-12 w-12 rounded-xl bg-brand-50 object-cover"
                />
              ) : (
                <span key={item.id} aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <PackageIcon className="h-5 w-5" />
                </span>
              ),
            )}
            {extra > 0 && (
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-canvas text-sm font-semibold text-ink-700">
                +{extra}
              </span>
            )}
          </div>
          <p className="mt-1.5 truncate text-[13px] text-ink-500">{activeItems.map((item) => item.name).join(' · ')}</p>
        </div>
      )}

      <div className={canScanQr ? 'mt-4 grid grid-cols-2 gap-2' : 'mt-4'}>
        {canScanQr && (
          <button
            type="button"
            onClick={onScanQr}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-brand-solid px-3 text-[15px] font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
          >
            <QrCodeIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
            Escanear QR
          </button>
        )}
        <Link
          to={`/seller/sales/${sale.id}`}
          className={
            canScanQr
              ? 'flex h-12 w-full items-center justify-center gap-1 rounded-2xl border border-brand-700/20 bg-brand-50/70 px-3 text-[15px] font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98]'
              : 'flex h-12 w-full items-center justify-center gap-1 rounded-2xl bg-brand-solid text-[15px] font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]'
          }
        >
          Gestionar
          {!canScanQr && ' venta'}
          <ChevronRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
        </Link>
      </div>
    </article>
  )
}
