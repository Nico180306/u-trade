import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRightIcon,
  ClockIcon,
  FlameIcon,
  MapPinIcon,
  PackageIcon,
  StoreIcon,
} from '../../../shared/components/icons'
import { m, tapSpring } from '../../../shared/lib/motion'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { formatUSD } from '../../../shared/utils/format'
import type { PublicSaleSummary } from '../api'
import { getSaleTiming, getShortTiming } from '../saleTiming'
import { FavoriteButton } from './FavoriteButton'
import { MetaLine, type MetaLineItem } from './MetaLine'
import { SellerMini } from './SellerMini'
import { StatusChip } from './StatusChip'
import { TimeChip } from './TimeChip'

export interface SaleCardProps {
  sale: PublicSaleSummary
  serverTime: string
  /** `featured`: tarjeta de 260 px del carrusel "Destacadas" del Inicio. */
  variant?: 'default' | 'featured'
  /** Solo la primera imagen visible se carga sin lazy. */
  eagerImage?: boolean
  /** True si la venta pertenece al vendedor autenticado: muestra "Tu venta" y abre directo Gestión. */
  isOwnSale?: boolean
  /** Reservas pendientes de entrega (CONFIRMED) cuando es venta propia. */
  pendingReservationsCount?: number
}

/** Umbral para avisar "Quedan N" en la tarjeta. */
const LOW_STOCK_THRESHOLD = 5

/** "Cancha de Voley · Campus Miguel de Cervantes" → "Cancha de Voley". El lugar completo va en el detalle. */
function shortLocation(locationText: string): string {
  return locationText.split(/\s[·|–-]\s|,/)[0].trim() || locationText
}

function CoverImage({ url, alt, muted, eager = false }: { url: string | null; alt: string; muted: boolean; eager?: boolean }) {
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
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailedUrl(url)}
      className={`h-full w-full object-cover transition duration-200 ${muted ? 'grayscale' : ''}`}
    />
  )
}

export function SaleCard({
  sale,
  serverTime,
  variant = 'default',
  eagerImage = false,
  isOwnSale = false,
  pendingReservationsCount = 0,
}: SaleCardProps) {
  if (variant === 'featured') {
    return (
      <FeaturedSaleCard
        sale={sale}
        serverTime={serverTime}
        eagerImage={eagerImage}
        isOwnSale={isOwnSale}
        pendingReservationsCount={pendingReservationsCount}
      />
    )
  }
  return (
    <DefaultSaleCard
      sale={sale}
      serverTime={serverTime}
      isOwnSale={isOwnSale}
      pendingReservationsCount={pendingReservationsCount}
    />
  )
}

function getSaleCardDestination(saleId: string, isOwnSale: boolean, pendingReservationsCount: number): string {
  if (!isOwnSale) return `/sales/${saleId}`
  return pendingReservationsCount > 0 ? `/seller/sales/${saleId}?tab=reservations` : `/seller/sales/${saleId}`
}

function DefaultSaleCard({
  sale,
  serverTime,
  isOwnSale = false,
  pendingReservationsCount = 0,
}: Pick<SaleCardProps, 'sale' | 'serverTime' | 'isOwnSale' | 'pendingReservationsCount'>) {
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

  const targetTo = getSaleCardDestination(sale.id, isOwnSale, pendingReservationsCount)

  return (
    <div className="relative">
      <Link
        to={targetTo}
        aria-label={isOwnSale ? `Gestionar tu venta ${sale.title}` : `Ver venta ${sale.title} de ${sale.seller.venture_name}`}
        className={[
          'block rounded-3xl bg-surface p-2 shadow-soft transition duration-150 active:scale-[0.98]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          isOwnSale ? 'ring-1 ring-brand-700/35' : '',
          isSoldOut ? 'opacity-75' : '',
        ].join(' ')}
      >
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-brand-50">
          <CoverImage url={sale.cover_image_url} alt={`Portada de ${sale.title}`} muted={isSoldOut} />

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-scrim/60 to-transparent"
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
          {isOwnSale && (
            <span className="inline-flex w-fit items-center rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-700/20">
              Tu venta
            </span>
          )}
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

/**
 * Tarjeta destacada (carrusel del Inicio): 260 px, foto 4:3, UN chip con prioridad
 * "Cierra pronto" > "Pocas unidades" > estado, ring menta sutil y botón circular de 40 px.
 */
function FeaturedSaleCard({
  sale,
  serverTime,
  eagerImage,
  isOwnSale = false,
  pendingReservationsCount = 0,
}: Pick<SaleCardProps, 'sale' | 'serverTime' | 'eagerImage' | 'isOwnSale' | 'pendingReservationsCount'>) {
  const { nowMs } = useServerClock(serverTime, 30_000)
  const timing = getShortTiming(sale.phase, sale.starts_at, sale.ends_at, nowMs)
  const stock = sale.total_available_stock
  const isSoldOut = stock <= 0
  const isLowStock = !isSoldOut && stock <= LOW_STOCK_THRESHOLD
  const targetTo = getSaleCardDestination(sale.id, isOwnSale, pendingReservationsCount)

  const override = timing.closingSoon
    ? { label: 'Cierra pronto', icon: FlameIcon, iconClassName: 'text-brand-spark' }
    : isLowStock
      ? { label: 'Pocas unidades', icon: PackageIcon, iconClassName: 'text-accent-500' }
      : undefined

  return (
    <m.div {...tapSpring} className="relative h-full">
      <Link
        to={targetTo}
        aria-label={isOwnSale ? `Gestionar tu venta ${sale.title}` : `Ver venta ${sale.title} de ${sale.seller.venture_name}`}
        className={[
          'flex h-full flex-col rounded-3xl bg-surface p-2 shadow-[0_10px_28px_-12px_rgba(15,61,46,0.35)] ring-1 dark:shadow-[0_10px_28px_-12px_rgba(0,0,0,0.65)]',
          isOwnSale ? 'ring-brand-700/40' : 'ring-brand-mint/50',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
          isSoldOut ? 'opacity-75' : '',
        ].join(' ')}
      >
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-brand-50">
          <CoverImage url={sale.cover_image_url} alt="" muted={isSoldOut} eager={eagerImage} />
          <TimeChip
            timing={timing}
            override={override}
            className="absolute top-2.5 left-2.5 max-w-[calc(100%-4rem)]"
          />
        </div>

        <div className="flex flex-1 flex-col px-1.5 pt-3 pb-1">
          {isOwnSale && (
            <span className="mb-1 inline-flex w-fit items-center rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-700/20">
              Tu venta
            </span>
          )}
          <h3 className="truncate font-display text-base font-semibold text-ink-900">{sale.title}</h3>
          <div className="mt-1.5">
            <SellerMini
              ventureName={sale.seller.venture_name}
              logoUrl={sale.seller.logo_url}
              avgRating={sale.seller.avg_rating}
              reviewsCount={sale.seller.reviews_count}
            />
          </div>
          <div className="mt-auto flex items-end justify-between gap-2 pt-3">
            {sale.min_unit_price !== null ? (
              <p className="leading-none">
                <span className="block text-[10px] font-semibold tracking-wide text-ink-500 uppercase">Desde</span>
                <span className="mt-1 block font-display text-lg font-bold text-ink-900 tabular-nums">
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
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-solid text-white"
            >
              <ArrowUpRightIcon className="h-4 w-4" />
            </span>
          </div>
        </div>
      </Link>
      <FavoriteButton saleId={sale.id} saleTitle={sale.title} className="absolute top-2.5 right-2.5" />
    </m.div>
  )
}
