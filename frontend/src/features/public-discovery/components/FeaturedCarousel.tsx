import { useRef, useState } from 'react'
import { SectionHeading } from '../../../shared/components'
import type { PublicSaleSummary } from '../api'
import { SaleCard } from './SaleCard'

export interface FeaturedCarouselProps {
  sales: PublicSaleSummary[]
  serverTime: string
  sellerProfileId?: string | null
  pendingCountBySaleId?: Record<string, number>
}

const CARD_WIDTH = 260
const GAP = 12
/** Carrusel horizontal con scroll-snap, sin autoplay, con puntos indicadores. */
export function FeaturedCarousel({
  sales,
  serverTime,
  sellerProfileId = null,
  pendingCountBySaleId,
}: FeaturedCarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null)
  const [activeIndex, setActiveIndex] = useState(0)

  function handleScroll() {
    const track = trackRef.current
    if (!track) return
    const index = Math.round(track.scrollLeft / (CARD_WIDTH + GAP))
    setActiveIndex(Math.min(Math.max(index, 0), sales.length - 1))
  }

  return (
    <section aria-labelledby="featured-title" className="space-y-3">
      <SectionHeading
        id="featured-title"
        eyebrow="Destacadas"
        title="Lo que se mueve"
        mutedTitle="hoy en tu campus."
        stacked
      />

      <div role="region" aria-roledescription="carrusel" aria-label="Ventas destacadas" className="-mx-4">
        <ul
          ref={trackRef}
          onScroll={handleScroll}
          className="flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {sales.map((sale, index) => (
            <li
              key={sale.id}
              aria-roledescription="diapositiva"
              aria-label={`${index + 1} de ${sales.length}`}
              className="w-[260px] shrink-0 snap-start"
            >
              <SaleCard
                sale={sale}
                serverTime={serverTime}
                variant="featured"
                eagerImage={index === 0}
                isOwnSale={Boolean(sellerProfileId && sale.seller.id === sellerProfileId)}
                pendingReservationsCount={pendingCountBySaleId?.[sale.id] ?? 0}
              />
            </li>
          ))}
        </ul>
      </div>

      <div aria-hidden="true" className="flex justify-center gap-1.5">
        {sales.map((sale, index) => (
          <span
            key={sale.id}
            className={`h-1.5 rounded-full transition-all duration-200 ${index === activeIndex ? 'w-5 bg-brand-700' : 'w-1.5 bg-line-strong/50'}`}
          />
        ))}
      </div>
    </section>
  )
}

export function FeaturedCarouselSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      <div className="skeleton-shimmer h-3 w-24 rounded-lg bg-line/70" />
      <div className="skeleton-shimmer h-7 w-48 rounded-lg bg-line/70" />
      <div className="-mx-4 flex gap-3 overflow-hidden px-4">
        {[0, 1].map((key) => (
          <div key={key} className="w-[260px] shrink-0 rounded-3xl bg-surface p-2 shadow-soft">
            <div className="skeleton-shimmer aspect-[4/3] rounded-2xl bg-line/70" />
            <div className="space-y-2 px-1.5 pt-3 pb-2">
              <div className="skeleton-shimmer h-4 w-3/4 rounded-lg bg-line/70" />
              <div className="skeleton-shimmer h-3 w-1/2 rounded-lg bg-line/70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
