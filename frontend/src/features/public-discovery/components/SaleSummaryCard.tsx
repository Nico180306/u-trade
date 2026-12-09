import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRightIcon, StarIcon } from '../../../shared/components/icons'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'

const LONG_DESCRIPTION_CHARS = 110

export interface SaleSummaryCardProps {
  title: string
  description: string
  seller: {
    id: string
    venture_name: string
    logo_url: string | null
    avg_rating: string
    reviews_count: number
  }
}

export function SaleSummaryCard({ title, description, seller }: SaleSummaryCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const rating = Number(seller.avg_rating)
  const hasReviews = seller.reviews_count > 0 && Number.isFinite(rating)
  const isLongDescription = description.length > LONG_DESCRIPTION_CHARS

  return (
    <section className="relative -mt-12 rounded-3xl bg-surface p-5 shadow-soft">
      <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-ink-900">{title}</h1>

      <Link
        to={`/sellers/${seller.id}`}
        aria-label={`Ver emprendimiento ${seller.venture_name}`}
        className="-mx-2 mt-3 flex min-h-12 items-center gap-3 rounded-2xl px-2 py-1.5 transition duration-150 hover:bg-canvas active:scale-[0.99]"
      >
        <SellerAvatar ventureName={seller.venture_name} logoUrl={seller.logo_url} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink-900">{seller.venture_name}</span>
          <span className="flex items-center gap-1 text-[13px] text-ink-500">
            {hasReviews ? (
              <>
                <StarIcon className="h-3.5 w-3.5 fill-star text-star" />
                {rating.toFixed(1)} · {seller.reviews_count} {seller.reviews_count === 1 ? 'reseña' : 'reseñas'}
              </>
            ) : (
              'Sin reseñas todavía'
            )}
          </span>
        </span>
        <ChevronRightIcon className="h-5 w-5 shrink-0 text-ink-500" />
      </Link>

      {description && (
        <div className="mt-3">
          <p className={['text-[15px] leading-relaxed text-ink-700', isExpanded ? '' : 'line-clamp-2'].join(' ')}>
            {description}
          </p>
          {isLongDescription && (
            <button
              type="button"
              onClick={() => setIsExpanded((value) => !value)}
              aria-expanded={isExpanded}
              className="mt-1 inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-700 hover:text-brand-900"
            >
              {isExpanded ? 'Ver menos' : 'Ver más'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
