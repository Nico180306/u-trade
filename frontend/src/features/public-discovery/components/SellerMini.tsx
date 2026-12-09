import { StarIcon } from '../../../shared/components/icons'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'

export interface SellerMiniProps {
  ventureName: string
  logoUrl: string | null
  avgRating: string
  reviewsCount: number
}

export function SellerMini({ ventureName, logoUrl, avgRating, reviewsCount }: SellerMiniProps) {
  const rating = Number(avgRating)
  const hasReviews = reviewsCount > 0 && Number.isFinite(rating)

  return (
    <div className="flex min-w-0 items-center gap-2">
      <SellerAvatar ventureName={ventureName} logoUrl={logoUrl} size="xs" />
      <span className="truncate text-[13px] font-medium text-ink-900/90">{ventureName}</span>
      {hasReviews ? (
        <span className="flex shrink-0 items-center gap-0.5 text-xs text-ink-500">
          <StarIcon className="h-3 w-3 fill-star text-star" />
          <span className="font-semibold text-ink-700 tabular-nums">{rating.toFixed(1)}</span>
          <span>
            · {reviewsCount} {reviewsCount === 1 ? 'reseña' : 'reseñas'}
          </span>
        </span>
      ) : (
        <span className="shrink-0 text-xs text-ink-500">Nuevo</span>
      )}
    </div>
  )
}
