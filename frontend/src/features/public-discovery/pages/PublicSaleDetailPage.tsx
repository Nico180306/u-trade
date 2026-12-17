import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../../../api/client'
import { Alert, Countdown, Skeleton } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { ClockIcon, MapPinIcon } from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorFriendlyRange } from '../../../shared/utils/format'
import { ReportActionButton } from '../../reports/components/ReportActionButton'
import { QuickReservePanel } from '../../reservations'
import { usePublicSaleDetail } from '../api'
import { HeroGallery } from '../components/HeroGallery'
import { InfoRow } from '../components/InfoRow'
import { PaymentMethods } from '../components/PaymentMethods'
import { SaleSummaryCard } from '../components/SaleSummaryCard'

const CLOCK_REFRESH_MS = 60_000

/** Sin historial (enlace directo) lleva a Ventas de hoy; con historial, a la pantalla anterior. */
function SaleBackButton({ variant }: { variant?: 'default' | 'overlay' }) {
  return <BackButton to="/" label="Ventas de hoy" ariaLabel="Volver a Ventas de hoy" variant={variant} />
}

function SaleDetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span role="status" className="sr-only">
        Cargando detalle de la venta…
      </span>
      <div className="relative -mx-4 -mt-6 sm:mx-0 sm:mt-0">
        <Skeleton className="aspect-[16/10] w-full rounded-none rounded-b-[2rem] sm:rounded-3xl" />
        <div className="absolute top-5 left-4 sm:top-4">
          <SaleBackButton variant="overlay" />
        </div>
      </div>
      <div className="relative -mt-12 space-y-3 rounded-3xl bg-surface p-5 shadow-soft">
        <Skeleton className="h-7 w-3/4" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-4 w-full" />
      </div>
      <Skeleton className="h-36 w-full rounded-3xl" />
      <Skeleton className="h-32 w-full rounded-3xl" />
      <Skeleton className="h-32 w-full rounded-3xl" />
    </div>
  )
}

export function PublicSaleDetailPage() {
  const { id } = useParams<{ id: string }>()
  const saleQuery = usePublicSaleDetail(id)
  const { nowMs } = useServerClock(saleQuery.data?.server_time ?? null, CLOCK_REFRESH_MS)
  usePageTitle(saleQuery.data ? saleQuery.data.title : saleQuery.isError ? 'Venta no disponible' : 'Detalle de venta')

  if (saleQuery.isPending) {
    return <SaleDetailSkeleton />
  }

  if (saleQuery.isError) {
    const isNotFound =
      saleQuery.error instanceof ApiError &&
      (saleQuery.error.status === 404 || saleQuery.error.code === 'NOT_FOUND')

    if (isNotFound) {
      return (
        <div className="space-y-4">
          <SaleBackButton />
          <section className="rounded-2xl border border-line bg-surface p-6 text-center">
            <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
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
        </div>
      )
    }

    return (
      <div className="space-y-4">
        <SaleBackButton />
        <Alert variant="error" title="No se pudo cargar la venta">
          <p>{getErrorMessage(saleQuery.error)}</p>
          <button
            type="button"
            onClick={() => void saleQuery.refetch()}
            className="mt-3 min-h-11 cursor-pointer rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-900 hover:bg-canvas"
          >
            Reintentar
          </button>
        </Alert>
      </div>
    )
  }

  const sale = saleQuery.data
  const isActive = sale.phase === 'ACTIVE'

  return (
    <article className="flex flex-col gap-6 sm:pb-24">
      <HeroGallery
        imageUrl={sale.cover_image_url}
        alt={`Portada de ${sale.title}`}
        topLeft={<SaleBackButton variant="overlay" />}
        overlay={
          <span className="inline-flex min-h-9 items-center gap-2 rounded-full bg-surface/75 px-3 text-sm font-semibold text-ink-900 shadow-soft backdrop-blur-md">
            <span
              aria-hidden="true"
              className={['h-2 w-2 rounded-full', isActive ? 'live-dot bg-feedback-success' : 'bg-phase-upcoming'].join(' ')}
            />
            <Countdown
              targetIso={isActive ? sale.ends_at : sale.starts_at}
              serverTimeIso={sale.server_time}
              prefix={isActive ? 'Cierra en ' : 'Empieza en '}
              expiredLabel={isActive ? 'Venta cerrada' : 'Por empezar'}
              urgentClassName="text-accent-800"
              onExpire={() => void saleQuery.refetch()}
            />
          </span>
        }
      />

      <SaleSummaryCard title={sale.title} description={sale.description} seller={sale.seller} />

      <dl className="space-y-4 rounded-3xl bg-surface p-5 shadow-soft">
        <InfoRow
          icon={ClockIcon}
          label="Horario"
          value={formatEcuadorFriendlyRange(sale.starts_at, sale.ends_at, nowMs)}
        />
        <InfoRow icon={MapPinIcon} label="Lugar de retiro" value={sale.location_text} />
      </dl>

      <PaymentMethods methods={sale.accepted_payment_methods} />

      <section data-slot="quick-reserve-panel" aria-label="Productos y reserva" className="pt-2">
        <QuickReservePanel sale={sale} />
      </section>

      <footer className="flex justify-center empty:hidden">
        <ReportActionButton
          appearance="link"
          targetType="SALE"
          targetId={sale.id}
          targetLabel="esta venta"
          targetSellerProfileId={sale.seller.id}
        />
      </footer>
    </article>
  )
}
