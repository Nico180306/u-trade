import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon, MapPinIcon, StarIcon, StoreIcon } from '../../../shared/components/icons'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { formatUSD } from '../../../shared/utils/format'
import type { PublicSaleSummary } from '../api'
import { getShortTiming } from '../saleTiming'
import { FavoriteButton } from './FavoriteButton'
import { TimeChip } from './TimeChip'

export interface SaleTileProps {
  sale: PublicSaleSummary
  serverTime: string
  /** True si la venta pertenece al vendedor autenticado: muestra "Tu venta" y abre directo Gestión. */
  isOwnSale?: boolean
  /** Reservas pendientes de entrega (CONFIRMED) cuando es venta propia. */
  pendingReservationsCount?: number
  /** En Favoritos: quitar con "Deshacer" en vez de alternar el corazón. */
  onRemoveFavorite?: () => void
}

const LOW_STOCK_THRESHOLD = 5

/** "Cancha de Voley · Campus Miguel de Cervantes" → "Cancha de Voley". */
function shortLocation(locationText: string): string {
  return locationText.split(/\s[·|–-]\s|,/)[0].trim() || locationText
}

function Cover({ url, muted, dimmed }: { url: string | null; muted: boolean; dimmed: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  if (!url || failedUrl === url) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-brand-50 via-brand-100 to-brand-mint/40">
        <StoreIcon aria-hidden="true" className="h-9 w-9 text-brand-700/40" />
      </div>
    )
  }

  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
      className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 ${muted ? 'grayscale' : ''} ${dimmed ? 'opacity-80 saturate-75' : ''}`}
    />
  )
}

/**
 * Tarjeta compacta del feed del Inicio (2 columnas en el celular): foto cuadrada, estado en la foto,
 * título, emprendimiento con calificación, precio y una píldora oscura de acción.
 * Toda la tarjeta es un solo enlace; el corazón va como hermano para no anidar botones en <a>.
 */
export function SaleTile({
  sale,
  serverTime,
  isOwnSale = false,
  pendingReservationsCount = 0,
  onRemoveFavorite,
}: SaleTileProps) {
  const { nowMs } = useServerClock(serverTime, 30_000)
  const timing = getShortTiming(sale.phase, sale.starts_at, sale.ends_at, nowMs)

  const stock = sale.total_available_stock
  const isSoldOut = stock <= 0
  const isLowStock = !isSoldOut && stock <= LOW_STOCK_THRESHOLD
  const rating = Number(sale.seller.avg_rating)
  const hasReviews = sale.seller.reviews_count > 0 && Number.isFinite(rating)
  const targetTo = isOwnSale
    ? pendingReservationsCount > 0
      ? `/seller/sales/${sale.id}?tab=reservations`
      : `/seller/sales/${sale.id}`
    : `/sales/${sale.id}`
  const linkAriaLabel = isOwnSale
    ? `Gestionar tu venta ${sale.title}`
    : `Ver venta ${sale.title} de ${sale.seller.venture_name}`

  return (
    <div className="relative h-full">
      <Link
        to={targetTo}
        aria-label={linkAriaLabel}
        className={[
          'group flex h-full flex-col rounded-[24px] bg-surface p-1.5 shadow-soft ring-1 transition duration-150 active:scale-[0.98]',
          isOwnSale ? 'ring-brand-700/35' : 'ring-line/70',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
          isSoldOut ? 'opacity-75' : '',
        ].join(' ')}
      >
        <div className="relative aspect-square overflow-hidden rounded-[19px] bg-canvas">
          <Cover url={sale.cover_image_url} muted={isSoldOut} dimmed={timing.tone === 'soon'} />

          {/* Ancho máximo = foto − corazón (36 px) − márgenes: el chip nunca toca el corazón. */}
          <TimeChip timing={timing} size="compact" className="absolute top-2 left-2 max-w-[calc(100%-3.5rem)]" />

          {(isSoldOut || isLowStock) && (
            <span
              className={[
                'absolute bottom-2 left-2 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                isSoldOut ? 'bg-surface/90 text-ink-700' : 'bg-accent-100 text-accent-800',
              ].join(' ')}
            >
              {isSoldOut ? 'Agotado' : `Quedan ${stock}`}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col px-1.5 pt-2.5 pb-1">
          {isOwnSale && (
            <span className="mb-1 inline-flex w-fit items-center rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-700/20">
              Tu venta
            </span>
          )}
          <h3 className="truncate font-display text-[15px] leading-snug font-semibold text-ink-900">
            {sale.title}
          </h3>

          <p className="mt-1 flex min-w-0 items-center gap-1 text-xs text-ink-500">
            {hasReviews ? (
              <>
                <StarIcon aria-hidden="true" className="h-3 w-3 shrink-0 fill-star text-star" />
                <span className="font-semibold text-ink-700 tabular-nums">{rating.toFixed(1)}</span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <span className="truncate">{sale.seller.venture_name}</span>
          </p>

          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-ink-500">
            <MapPinIcon aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span className="truncate">{shortLocation(sale.location_text)}</span>
          </p>

          <div className="mt-auto flex items-end justify-between gap-1 pt-3">
            {sale.min_unit_price !== null ? (
              <p className="min-w-0 leading-none">
                <span className="block text-[10px] font-semibold tracking-wide text-ink-500 uppercase">Desde</span>
                <span className="mt-1 block font-display text-[17px] font-bold text-ink-900 tabular-nums">
                  {formatUSD(sale.min_unit_price)}
                </span>
              </p>
            ) : (
              <p className="text-xs font-medium text-ink-700">
                {sale.items_count} {sale.items_count === 1 ? 'producto' : 'productos'}
              </p>
            )}
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-950 text-white transition duration-150 group-hover:bg-brand-800 dark:bg-brand-solid dark:group-hover:bg-brand-solid-hover"
            >
              <ArrowRightIcon className="h-4 w-4" />
            </span>
          </div>
        </div>
      </Link>

      <FavoriteButton
        saleId={sale.id}
        saleTitle={sale.title}
        className="absolute top-1 right-1"
        onRemove={onRemoveFavorite}
      />
    </div>
  )
}

export function SaleTileSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-[24px] bg-surface p-1.5 shadow-soft ring-1 ring-line/70">
      <div className="skeleton-shimmer aspect-square rounded-[19px] bg-line/70" />
      <div className="space-y-2 px-1.5 pt-3 pb-2">
        <div className="skeleton-shimmer h-4 w-4/5 rounded-lg bg-line/70" />
        <div className="skeleton-shimmer h-3 w-3/5 rounded-lg bg-line/70" />
        <div className="skeleton-shimmer mt-3 h-6 w-1/2 rounded-lg bg-line/70" />
      </div>
    </div>
  )
}
