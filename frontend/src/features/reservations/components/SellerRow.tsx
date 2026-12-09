import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { StarIcon } from '../../../shared/components/icons'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'

export interface SellerRowProps {
  ventureName: string
  logoUrl: string | null
  /** Sin calificación (p. ej. la API de reservas no la envía) se muestra `subtitle`. */
  avgRating?: string
  reviewsCount?: number
  /** Texto antes del nombre: "Reservas con DragonFly". Vacío para mostrar solo el nombre. */
  prefix?: string
  subtitle?: string
  /** Enlace al perfil público del emprendimiento. */
  href?: string
  /** Botones a la derecha (WhatsApp, llamar). */
  actions?: ReactNode
}

export function SellerRow({
  ventureName,
  logoUrl,
  avgRating,
  reviewsCount,
  prefix = 'Reservas con',
  subtitle,
  href,
  actions,
}: SellerRowProps) {
  const rating = Number(avgRating)
  const hasRatingData = avgRating !== undefined && reviewsCount !== undefined
  const hasReviews = hasRatingData && reviewsCount > 0 && Number.isFinite(rating)

  const identity = (
    <>
      <SellerAvatar ventureName={ventureName} logoUrl={logoUrl} size="sm" />
      <div className="min-w-0">
        <p className="truncate text-[15px] text-ink-700">
          {prefix && <>{prefix} </>}
          <span className="font-semibold text-ink-900">{ventureName}</span>
        </p>
        {hasReviews ? (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-500">
            <StarIcon className="h-3.5 w-3.5 fill-star text-star" />
            <span className="font-semibold text-ink-700 tabular-nums">{rating.toFixed(1)}</span>
            <span>
              · {reviewsCount} {reviewsCount === 1 ? 'reseña' : 'reseñas'}
            </span>
          </p>
        ) : hasRatingData ? (
          <p className="mt-0.5 text-xs text-ink-500">Sin reseñas todavía</p>
        ) : (
          subtitle && <p className="mt-0.5 truncate text-xs text-ink-500">{subtitle}</p>
        )}
      </div>
    </>
  )

  return (
    <div className="flex items-center gap-3">
      {href ? (
        <Link to={href} className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
          {identity}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{identity}</div>
      )}
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  )
}
