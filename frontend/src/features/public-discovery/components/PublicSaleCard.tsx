import { Link } from 'react-router-dom'
import { Badge, Countdown } from '../../../shared/components'
import { ClockIcon, MapPinIcon, StarIcon } from '../../../shared/components/icons'
import { formatEcuadorSaleSchedule, formatUSD } from '../../../shared/utils/format'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'
import type { PublicSaleSummary } from '../api'
import { PaymentMethods } from './PaymentMethods'
import { PublicStockBadge } from './PublicStockBadge'

export interface PublicSaleCardProps {
  sale: PublicSaleSummary
  serverTime: string
}

export function PublicSaleCard({ sale, serverTime }: PublicSaleCardProps) {
  const isActive = sale.phase === 'ACTIVE'
  const numericRating = Number(sale.seller.avg_rating)
  const hasReviews = sale.seller.reviews_count > 0 && Number.isFinite(numericRating)

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
      {sale.cover_image_url ? (
        <img
          src={sale.cover_image_url}
          alt={`Portada de ${sale.title}`}
          className="h-44 w-full object-cover"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="flex h-32 items-center justify-center bg-brand-50 px-5 text-center">
          <span className="text-sm font-semibold text-brand-700">Venta estudiantil</span>
        </div>
      )}

      <div className="space-y-4 p-4">
        <div>
          <div className="flex items-center justify-between gap-3">
            <Badge variant={isActive ? 'success' : 'info'}>
              {isActive && <span aria-hidden="true" className="live-dot h-2 w-2 rounded-full bg-feedback-success" />}
              {isActive ? 'En curso' : 'Próxima'}
            </Badge>
            <PublicStockBadge stock={sale.total_available_stock} />
          </div>
          <h2 className="mt-2 font-display text-xl font-semibold leading-tight text-ink-900">{sale.title}</h2>
        </div>

        <div
          className={[
            'flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold',
            isActive ? 'bg-brand-50 text-brand-900' : 'bg-phase-upcoming/10 text-phase-upcoming',
          ].join(' ')}
        >
          <ClockIcon className="h-4 w-4 shrink-0" />
          <Countdown
            targetIso={isActive ? sale.ends_at : sale.starts_at}
            serverTimeIso={serverTime}
            prefix={isActive ? 'Cierra en ' : 'Empieza en '}
            expiredLabel={isActive ? 'Venta cerrada' : 'Por empezar'}
          />
        </div>

        <div className="space-y-1.5 text-sm">
          <p className="font-semibold text-ink-900">
            {formatEcuadorSaleSchedule(sale.starts_at, sale.ends_at)}
          </p>
          <p className="flex items-start gap-1.5 text-ink-700">
            <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
            {sale.location_text}
          </p>
          <p className="text-ink-700">
            <span className="font-semibold text-ink-900">
              {sale.min_unit_price === null ? 'Precio no disponible' : `Desde ${formatUSD(sale.min_unit_price)}`}
            </span>
            <span className="text-ink-500"> · {sale.items_count} {sale.items_count === 1 ? 'producto' : 'productos'}</span>
          </p>
        </div>

        <PaymentMethods methods={sale.accepted_payment_methods} />

        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <Link
            to={`/sellers/${sale.seller.id}`}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1 py-1.5 text-sm font-bold text-ink-900 hover:bg-canvas"
          >
            <SellerAvatar
              ventureName={sale.seller.venture_name}
              logoUrl={sale.seller.logo_url}
              size="sm"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{sale.seller.venture_name}</span>
              <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-ink-500">
                {hasReviews ? (
                  <>
                    <StarIcon className="h-3.5 w-3.5 fill-accent-500 text-accent-500" />
                    {numericRating.toFixed(1)} · {sale.seller.reviews_count} reseñas
                  </>
                ) : (
                  'Sin reseñas'
                )}
              </span>
            </span>
          </Link>
          <Link
            to={`/sales/${sale.id}`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-900"
          >
            Ver productos
          </Link>
        </div>
      </div>
    </article>
  )
}
