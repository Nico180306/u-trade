import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../../../api/client'
import { Alert, Badge, Countdown, Skeleton } from '../../../shared/components'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { formatEcuadorSaleSchedule, formatUSD } from '../../../shared/utils/format'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { usePublicSaleDetail } from '../api'
import { QuickReservePanel } from '../../reservations'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'
import { PaymentMethods } from '../components/PaymentMethods'
import { PublicStockBadge } from '../components/PublicStockBadge'
import { ReportActionButton } from '../../reports/components/ReportActionButton'

export function PublicSaleDetailPage() {
  const { id } = useParams<{ id: string }>()
  const saleQuery = usePublicSaleDetail(id)

  usePageTitle(
    saleQuery.data
      ? saleQuery.data.title
      : saleQuery.isError
        ? 'Venta no disponible'
        : 'Detalle de venta',
  )

  if (saleQuery.isPending) {
    return (
      <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Cargando detalle de la venta…</span>
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  }

  if (saleQuery.isError) {
    const isNotFound =
      saleQuery.error instanceof ApiError &&
      (saleQuery.error.status === 404 || saleQuery.error.code === 'NOT_FOUND')

    if (isNotFound) {
      return (
        <section className="rounded-2xl border border-line bg-surface p-6 text-center">
          <h1 className="text-xl font-extrabold text-ink-900">
            Esta venta no existe o ya no está disponible
          </h1>
          <p className="mt-2 text-sm text-ink-700">
            Puede haber sido cancelada, cerrada o retirada por el emprendimiento.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white"
          >
            Volver a Ventas de hoy
          </Link>
        </section>
      )
    }

    return (
      <Alert variant="error" title="No se pudo cargar la venta">
        <p>{getErrorMessage(saleQuery.error)}</p>
        <button
          type="button"
          onClick={() => void saleQuery.refetch()}
          className="mt-3 min-h-11 cursor-pointer rounded-xl border border-ink-500 bg-surface px-4 text-sm font-semibold text-ink-900 hover:bg-canvas"
        >
          Reintentar
        </button>
      </Alert>
    )
  }

  const sale = saleQuery.data
  const isActive = sale.phase === 'ACTIVE'
  const numericRating = Number(sale.seller.avg_rating)

  return (
    <article className="space-y-5">
      {sale.cover_image_url ? (
        <img
          src={sale.cover_image_url}
          alt={`Portada de ${sale.title}`}
          className="h-52 w-full rounded-2xl border border-line object-cover"
          decoding="async"
        />
      ) : (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-line bg-brand-50">
          <p className="text-sm font-semibold text-brand-700">Venta estudiantil</p>
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Badge variant={isActive ? 'success' : 'info'}>
              {isActive ? 'En curso' : 'Próxima'}
            </Badge>
            <h1 className="mt-2 text-2xl font-extrabold leading-tight text-ink-900">{sale.title}</h1>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-ink-700">{sale.description}</p>

        <div className="grid gap-3 rounded-xl bg-canvas p-4 text-sm">
          <p className="font-semibold text-ink-900">
            {formatEcuadorSaleSchedule(sale.starts_at, sale.ends_at)}
          </p>
          <p className="text-ink-700">
            <span aria-hidden="true" className="mr-1">⌖</span>
            {sale.location_text}
          </p>
          <p className="font-semibold text-brand-700">
            <Countdown
              targetIso={isActive ? sale.ends_at : sale.starts_at}
              serverTimeIso={sale.server_time}
              prefix={isActive ? 'Cierra en ' : 'Inicia en '}
              expiredLabel={isActive ? 'Venta cerrada' : 'Próxima por iniciar'}
            />
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink-900">Stock disponible:</span>
            <PublicStockBadge stock={sale.total_available_stock} />
          </div>
        </div>

        <PaymentMethods methods={sale.accepted_payment_methods} />

        <Link
          to={`/sellers/${sale.seller.id}`}
          className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-ink-500 px-4 py-3 hover:bg-canvas"
          aria-label={`Ver emprendimiento ${sale.seller.venture_name}`}
        >
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <SellerAvatar
              ventureName={sale.seller.venture_name}
              logoUrl={sale.seller.logo_url}
              size="sm"
            />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink-900">
                {sale.seller.venture_name}
              </span>
              <span className="mt-0.5 block text-xs text-ink-500">
                ★ {Number.isFinite(numericRating) ? numericRating.toFixed(1) : '0.0'} ·{' '}
                {sale.seller.reviews_count} reseñas
              </span>
            </span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-lg text-brand-700">›</span>
        </Link>
        <div className="flex justify-end empty:hidden">
          <ReportActionButton
            targetType="SALE"
            targetId={sale.id}
            targetLabel="esta venta"
            targetSellerProfileId={sale.seller.id}
          />
        </div>
      </div>

      <section aria-labelledby="products-heading" className="space-y-3">
        <h2 id="products-heading" className="text-lg font-extrabold text-ink-900">
          Productos disponibles
        </h2>
        {sale.items.length === 0 ? (
          <Alert variant="info" title="Aún no hay productos activos">
            Esta venta no tiene productos disponibles en este momento.
          </Alert>
        ) : (
          <div className="space-y-3">
            {sale.items.map((item) => (
              <article
                key={item.id}
                className="flex gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs"
              >
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.name}
                    className="h-24 w-24 shrink-0 rounded-xl border border-line object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-canvas text-xs font-semibold text-ink-500">
                    Sin foto
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 flex-1 break-words text-sm font-bold leading-tight text-ink-900">
                      {item.name}
                    </h3>
                    <PublicStockBadge stock={item.available_stock} />
                  </div>
                  <p className="mt-1 break-words text-xs leading-relaxed text-ink-700">
                    {item.description}
                  </p>
                  <p className="mt-2 text-base font-extrabold text-brand-700">
                    {formatUSD(item.unit_price)}
                  </p>
                  <p className="mt-1 text-xs text-ink-500">
                    Máx. {item.max_per_buyer} por persona
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section data-slot="quick-reserve-panel" aria-label="Reserva rápida">
        <QuickReservePanel sale={sale} />
      </section>
    </article>
  )
}
