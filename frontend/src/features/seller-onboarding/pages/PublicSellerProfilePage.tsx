import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../../../api/client'
import { Alert, Badge, Skeleton } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { usePublicSellerProfile } from '../api'
import { SellerAvatar } from '../components/SellerAvatar'
import { usePublicSales } from '../../public-discovery/api'
import { SaleCard } from '../../public-discovery/components/SaleCard'
import { PublicReviewsSection } from '../../reviews/components/PublicReviewsSection'
import { ReportActionButton } from '../../reports/components/ReportActionButton'
import { StarIcon } from '../../../shared/components/icons'

export function PublicSellerProfilePage() {
  const { id } = useParams<{ id: string }>()
  const profileQuery = usePublicSellerProfile(id)
  const salesQuery = usePublicSales({ scope: 'today', sellerId: id })

  usePageTitle(
    profileQuery.data
      ? profileQuery.data.venture_name
      : profileQuery.isError
        ? 'Emprendimiento no disponible'
        : 'Perfil de emprendimiento',
  )

  const backButton = <BackButton to="/" label="Ventas de hoy" ariaLabel="Volver a Ventas de hoy" />

  if (profileQuery.isPending) {
    return (
      <div className="space-y-4">
        {backButton}
        <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Cargando perfil del emprendimiento…</span>
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      </div>
    )
  }

  if (profileQuery.isError) {
    const isNotFound =
      profileQuery.error instanceof ApiError &&
      (profileQuery.error.status === 404 || profileQuery.error.code === 'NOT_FOUND')

    if (isNotFound) {
      return (
        <div className="space-y-4">
          {backButton}
          <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-canvas text-lg font-bold text-ink-500">
              ?
            </div>
            <div>
              <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Emprendimiento no encontrado</h1>
              <p className="mt-1.5 text-sm text-ink-700">
                Este emprendimiento no existe o no se encuentra activo en U-Trade.
              </p>
            </div>
            <Link
              to="/"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand-solid px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-solid-hover"
            >
              Volver al inicio
            </Link>
          </section>
        </div>
      )
    }

    return (
      <div className="space-y-4">
        {backButton}
        <Alert variant="error" title="No se pudo cargar el emprendimiento">
          {getErrorMessage(profileQuery.error)}
        </Alert>
      </div>
    )
  }

  const seller = profileQuery.data
  const numericRating = Number(seller.avg_rating)
  const hasReviews = seller.reviews_count > 0 && Number.isFinite(numericRating)

  return (
    <div className="space-y-5">
      {backButton}
      <section className="rounded-3xl bg-surface p-5 shadow-soft">
        <div className="flex items-start gap-4">
          <SellerAvatar ventureName={seller.venture_name} logoUrl={seller.logo_url} size="lg" />
          <div className="min-w-0 flex-1">
            <Badge variant="info">Emprendimiento UISEK</Badge>
            <h1 className="mt-1.5 font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
              {seller.venture_name}
            </h1>
            <p className="mt-1 text-xs text-ink-500">
              En U-Trade desde {formatEcuadorDateTime(seller.created_at)}
            </p>
          </div>
        </div>
        <div className="mt-4 flex justify-end empty:hidden">
          <ReportActionButton
            targetType="SELLER"
            targetId={seller.id}
            targetLabel="este emprendimiento"
            targetSellerProfileId={seller.id}
          />
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            Sobre el emprendimiento
          </h2>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-700">
            {seller.description}
          </p>
        </div>
      </section>

      <section className="rounded-3xl bg-surface p-5 shadow-soft">
        <h2 className="text-[17px] font-semibold text-ink-900">Ventas de hoy / próximas</h2>

        {salesQuery.isPending ? (
          <div className="mt-4 space-y-3" role="status" aria-live="polite" aria-busy="true">
            <span className="sr-only">Cargando ventas del emprendimiento…</span>
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
        ) : salesQuery.isError ? (
          <Alert variant="error" title="No se pudieron cargar las ventas" className="mt-4">
            {getErrorMessage(salesQuery.error)}
          </Alert>
        ) : salesQuery.data.results.length === 0 ? (
          <p className="mt-3 text-sm text-ink-700">
            Este emprendimiento no tiene ventas activas o próximas para hoy.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {salesQuery.data.results.map((sale) => (
              <SaleCard
                key={sale.id}
                sale={sale}
                serverTime={salesQuery.data.server_time}
              />
            ))}
          </div>
        )}
      </section>

      {/* Métricas transparentes */}
      <section className="rounded-3xl bg-surface p-5 shadow-soft">
        <h2 className="text-[17px] font-semibold text-ink-900">Reputación y transparencia</h2>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-canvas p-3.5">
            <dt className="text-xs font-medium text-ink-500">Calificación promedio</dt>
            <dd className="mt-1 text-lg font-extrabold text-ink-900">
              {hasReviews ? (
                <span className="inline-flex items-center gap-1">
                  <StarIcon aria-hidden="true" className="h-4 w-4 fill-star text-star" />
                  {numericRating.toFixed(1)} / 5
                </span>
              ) : (
                'Sin calificaciones'
              )}
            </dd>
          </div>

          <div className="rounded-xl border border-line bg-canvas p-3.5">
            <dt className="text-xs font-medium text-ink-500">Reseñas verificadas</dt>
            <dd className="mt-1 text-lg font-extrabold text-ink-900">
              {seller.reviews_count}{' '}
              <span className="text-sm font-medium text-ink-500">
                {seller.reviews_count === 1 ? 'reseña' : 'reseñas'}
              </span>
            </dd>
          </div>

          <div className="rounded-xl border border-line bg-canvas p-3.5">
            <dt className="text-xs font-medium text-ink-500">Reservas liberadas</dt>
            <dd className="mt-1 text-lg font-extrabold text-ink-900">{seller.releases_count}</dd>
            <p className="mt-1 text-xs text-ink-500">
              Reservas liberadas por el vendedor durante ventas activas.
            </p>
          </div>
        </dl>
      </section>

      <PublicReviewsSection key={seller.id} sellerId={seller.id} />

      <div className="flex justify-center">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-900"
        >
          Volver a inicio
        </Link>
      </div>
    </div>
  )
}
