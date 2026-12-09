import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ClockIcon, MapPinIcon, StoreIcon } from '../../../shared/components/icons'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { formatUSD } from '../../../shared/utils/format'
import type { PublicSaleSummary } from '../api'
import { getSaleTiming } from '../saleTiming'
import { FavoriteButton } from './FavoriteButton'
import { MetaLine, type MetaLineItem } from './MetaLine'
import { SellerMini } from './SellerMini'
import { StatusChip } from './StatusChip'

export interface SaleCardProps {
  sale: PublicSaleSummary
  serverTime: string
}

/** Umbral para avisar "Quedan N" en la tarjeta. */
const LOW_STOCK_THRESHOLD = 5

/** "Cancha de Voley · Campus Miguel de Cervantes" → "Cancha de Voley". El lugar completo va en el detalle. */
function shortLocation(locationText: string): string {
  return locationText.split(/\s[·|–-]\s|,/)[0].trim() || locationText
}

function CoverImage({ url, alt, muted }: { url: string | null; alt: string; muted: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  if (!url || failedUrl === url) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-brand-50 via-brand-100 to-brand-mint/40">
        <StoreIcon aria-hidden="true" className="h-10 w-10 text-brand-700/40" />
      </div>
    )
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
      className={`h-full w-full object-cover transition duration-200 ${muted ? 'grayscale' : ''}`}
    />
  )
}

export function SaleCard({ sale, serverTime }: SaleCardProps) {
  const { nowMs } = useServerClock(serverTime, 1000)
  const timing = getSaleTiming(sale.phase, sale.starts_at, sale.ends_at, nowMs)

  const stock = sale.total_available_stock
  const isSoldOut = stock <= 0
  const isLowStock = !isSoldOut && stock <= LOW_STOCK_THRESHOLD

  // La fila de abajo no repite lo que ya dice el chip: si el chip trae la hora, solo va el lugar.
  const metaItems: MetaLineItem[] = [
    { icon: MapPinIcon, text: shortLocation(sale.location_text), srLabel: 'Lugar: ' },
  ]
  if (timing.metaTime) {
    metaItems.push({ icon: ClockIcon, text: timing.metaTime, srLabel: 'Horario: ' })
  }

  return (
    <div className="relative">
      <Link
        to={`/sales/${sale.id}`}
        aria-label={`Ver venta ${sale.title} de ${sale.seller.venture_name}`}
        className={[
          'block rounded-3xl bg-surface p-2 shadow-soft transition duration-150 active:scale-[0.98]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          isSoldOut ? 'opacity-75' : '',
        ].join(' ')}
      >
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-brand-50">
          <CoverImage url={sale.cover_image_url} alt={`Portada de ${sale.title}`} muted={isSoldOut} />

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-ink-900/50 to-transparent"
          />

          <div className="absolute top-2.5 left-2.5">
            <StatusChip tone={timing.tone} label={timing.chipLabel} />
          </div>

          <div className="absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2">
            <span className="text-xs font-semibold text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.35)]">
              {sale.items_count} {sale.items_count === 1 ? 'producto' : 'productos'}
            </span>
            {isSoldOut ? (
              <span className="rounded-full bg-surface/90 px-2.5 py-1 text-xs font-semibold text-ink-700">Agotado</span>
            ) : (
              isLowStock && (
                <span className="rounded-full bg-accent-100 px-2.5 py-1 text-xs font-semibold text-accent-800">
                  Quedan {stock}
                </span>
              )
            )}
          </div>
        </div>

        <div className="space-y-2.5 px-2 pt-3 pb-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="min-w-0 truncate font-display text-lg leading-snug font-semibold text-ink-900">
              {sale.title}
            </h2>
            {sale.min_unit_price !== null && (
              <p className="shrink-0 whitespace-nowrap">
                <span className="text-xs text-ink-500">Desde </span>
                <span className="text-lg font-bold text-brand-700 tabular-nums">{formatUSD(sale.min_unit_price)}</span>
              </p>
            )}
          </div>

          <SellerMini
            ventureName={sale.seller.venture_name}
            logoUrl={sale.seller.logo_url}
            avgRating={sale.seller.avg_rating}
            reviewsCount={sale.seller.reviews_count}
          />

          <MetaLine items={metaItems} />
        </div>
      </Link>

      {/* Hermano del enlace (no dentro): un botón dentro de un <a> no es válido y rompería la navegación. */}
      <FavoriteButton saleId={sale.id} saleTitle={sale.title} className="absolute top-3 right-3" />
    </div>
  )
}
