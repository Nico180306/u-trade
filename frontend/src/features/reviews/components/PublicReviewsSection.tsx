import { useState } from 'react'
import { Alert, Badge, Button, Skeleton } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { ReportActionButton } from '../../reports/components/ReportActionButton'
import { usePublicSellerReviews } from '../api/hooks'
import { StarIcon } from '../../../shared/components/icons'

interface PublicReviewsSectionProps {
  sellerId: string
}

export function PublicReviewsSection({ sellerId }: PublicReviewsSectionProps) {
  const [offset, setOffset] = useState(0)
  const reviewsQuery = usePublicSellerReviews(sellerId, offset)
  const pageSize = 20
  const count = reviewsQuery.data?.count ?? 0

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <h2 className="text-lg font-extrabold text-ink-900">Reseñas</h2>

      {reviewsQuery.isPending ? (
        <div className="mt-4 space-y-3" role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Cargando reseñas…</span>
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : reviewsQuery.isError ? (
        <Alert variant="error" title="No se pudieron cargar las reseñas" className="mt-3">
          <p>{getErrorMessage(reviewsQuery.error)}</p>
          <Button
            type="button"
            variant="secondary"
            className="mt-3"
            onClick={() => void reviewsQuery.refetch()}
          >
            Reintentar
          </Button>
        </Alert>
      ) : reviewsQuery.data.results.length === 0 ? (
        <p className="mt-3 text-sm text-ink-700">Este emprendimiento aún no tiene reseñas.</p>
      ) : (
        <>
          <ul className="mt-4 space-y-3">
            {reviewsQuery.data.results.map((review) => (
              <li key={review.id} className="rounded-xl border border-line bg-canvas p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink-900">{review.buyer_display_name}</p>
                    {review.is_uisek_verified_buyer && (
                      <Badge variant="info" className="mt-1">
                        Comprador UISEK verificado
                      </Badge>
                    )}
                  </div>
                  <span
                    role="img"
                    className="flex shrink-0 items-center gap-0.5"
                    aria-label={`Calificación: ${review.rating} de 5`}
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <StarIcon
                        key={value}
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 ${value <= review.rating ? 'fill-star text-star' : 'text-line-strong'}`}
                      />
                    ))}
                  </span>
                </div>
                {review.comment && (
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-700">
                    {review.comment}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                  <time className="text-xs text-ink-500" dateTime={review.created_at}>
                    {formatEcuadorDateTime(review.created_at)}
                  </time>
                  <ReportActionButton
                    targetType="REVIEW"
                    targetId={review.id}
                    targetLabel="esta reseña"
                    isOwnContent={review.is_own}
                  />
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={offset === 0 || reviewsQuery.isFetching}
              onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
            >
              Anteriores
            </Button>
            <span className="text-xs text-ink-500">
              {Math.min(offset + 1, count)}–{Math.min(offset + pageSize, count)} de {count}
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={offset + pageSize >= count || reviewsQuery.isFetching}
              onClick={() => setOffset((current) => current + pageSize)}
            >
              Siguientes
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
