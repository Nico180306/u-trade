import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Countdown, Skeleton } from '../../../shared/components'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorSaleSchedule } from '../../../shared/utils/format'
import { useHealth } from '../../auth/hooks'
import { useMySellerProfile } from '../../seller-onboarding/api'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'
import { useDuplicateSellerSale, useSellerSales, type Sale } from '../api'
import { SaleStatusBadge } from '../components/SaleStatusBadge'
import {
  formatPaymentMethods,
  getCountdownTargetForSale,
  getStockSummaryText,
} from '../constants'

type SalesFilterKey = 'ALL' | 'LIVE' | 'DRAFT' | 'ARCHIVED'

const FILTER_TABS: readonly { key: SalesFilterKey; label: string }[] = [
  { key: 'ALL', label: 'Todas' },
  { key: 'LIVE', label: 'En curso y próximas' },
  { key: 'DRAFT', label: 'Borradores' },
  { key: 'ARCHIVED', label: 'Cerradas / Canceladas' },
]

function matchesFilter(sale: Sale, filter: SalesFilterKey): boolean {
  switch (filter) {
    case 'ALL':
      return true
    case 'LIVE':
      return (
        sale.status === 'PUBLISHED' &&
        (sale.phase === 'ACTIVE' || sale.phase === 'UPCOMING' || sale.phase === 'RECONCILING')
      )
    case 'DRAFT':
      return sale.status === 'DRAFT'
    case 'ARCHIVED':
      return sale.status === 'CANCELLED' || sale.phase === 'CLOSED'
  }
}

export function SellerSalesPage() {
  usePageTitle('Mis ventas')
  const navigate = useNavigate()
  const [activeFilter, setActiveFilter] = useState<SalesFilterKey>('ALL')
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  const sellerProfileQuery = useMySellerProfile()
  const salesQuery = useSellerSales()
  const healthQuery = useHealth()
  const duplicateMutation = useDuplicateSellerSale()

  const sales = useMemo(() => salesQuery.data ?? [], [salesQuery.data])
  const filteredSales = useMemo(
    () => sales.filter((sale) => matchesFilter(sale, activeFilter)),
    [sales, activeFilter],
  )

  const filterCounts = useMemo(() => {
    return {
      ALL: sales.length,
      LIVE: sales.filter((sale) => matchesFilter(sale, 'LIVE')).length,
      DRAFT: sales.filter((sale) => matchesFilter(sale, 'DRAFT')).length,
      ARCHIVED: sales.filter((sale) => matchesFilter(sale, 'ARCHIVED')).length,
    }
  }, [sales])

  function handleDuplicate(saleId: string) {
    setDuplicatingId(saleId)
    duplicateMutation.mutate(saleId, {
      onSuccess: (clonedSale) => {
        navigate(`/seller/sales/${clonedSale.id}?duplicated=1`)
      },
      onSettled: () => {
        setDuplicatingId(null)
      },
    })
  }

  const profile = sellerProfileQuery.data
  const serverTimeIso = healthQuery.data?.server_time ?? null

  return (
    <div className="space-y-5">
      {/* Encabezado del panel */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        {profile && (
          <div className="mb-4 flex items-center gap-3 border-b border-line pb-4">
            <SellerAvatar ventureName={profile.venture_name} logoUrl={profile.logo_url} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink-900">{profile.venture_name}</p>
              <p className="text-xs text-ink-500">Vendedor UISEK verificado</p>
            </div>
            <Link
              to="/seller/profile"
              className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-ink-500 bg-canvas px-3 text-xs font-semibold text-ink-900 transition-colors hover:bg-brand-50"
            >
              Mi emprendimiento
            </Link>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">Mis ventas</h1>
            <p className="mt-1 text-sm text-ink-700">
              Crea ventas programadas, ajusta stock en vivo con +1/+5/−1 y duplica ediciones
              anteriores.
            </p>
          </div>

          <Link
            to="/seller/sales/new"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand-700 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-900 sm:w-auto"
          >
            + Nueva venta
          </Link>
        </div>

        <div role="group" aria-label="Filtrar mis ventas" className="mt-4 flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => {
            const isSelected = activeFilter === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveFilter(tab.key)}
                className={[
                  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
                  isSelected
                    ? 'bg-brand-700 text-white'
                    : 'border border-ink-500 bg-surface text-ink-700 hover:bg-canvas',
                ].join(' ')}
              >
                <span>{tab.label}</span>
                <span
                  className={[
                    'rounded-full px-1.5 py-0.5 text-xs',
                    isSelected ? 'bg-white/20 text-white' : 'bg-canvas text-ink-500',
                  ].join(' ')}
                >
                  {filterCounts[tab.key]}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {duplicateMutation.isError && (
        <Alert variant="error">{getErrorMessage(duplicateMutation.error)}</Alert>
      )}

      {/* Estado de carga */}
      {salesQuery.isPending && (
        <div
          className="space-y-4"
          role="status"
          aria-live="polite"
          aria-busy="true"
          aria-label="Cargando tus ventas"
        >
          <span className="sr-only">Cargando tus ventas…</span>
          <Skeleton className="h-52 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
        </div>
      )}

      {/* Error de carga */}
      {salesQuery.isError && (
        <Alert variant="error" title="No pudimos cargar tus ventas">
          <p>{getErrorMessage(salesQuery.error)}</p>
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="mt-3"
            onClick={() => void salesQuery.refetch()}
          >
            Reintentar
          </Button>
        </Alert>
      )}

      {/* Lista vacía */}
      {!salesQuery.isPending && !salesQuery.isError && filteredSales.length === 0 && (
        <section className="rounded-2xl border border-dashed border-line bg-surface p-6 text-center">
          <h2 className="text-base font-bold text-ink-900">
            {sales.length === 0
              ? 'Todavía no tienes ventas programadas'
              : 'No hay ventas en esta categoría'}
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-700">
            {sales.length === 0
              ? 'Crea tu primer borrador, agrega tus productos con foto y publícalo para recibir reservas en campus.'
              : 'Prueba otro filtro o crea una nueva venta para tu siguiente jornada.'}
          </p>
          <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
            {activeFilter !== 'ALL' && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setActiveFilter('ALL')}
              >
                Ver todas las ventas
              </Button>
            )}
            <Link
              to="/seller/sales/new"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-700 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-900"
            >
              + Crear venta
            </Link>
          </div>
        </section>
      )}

      {/* Tarjetas de ventas */}
      {!salesQuery.isPending && !salesQuery.isError && filteredSales.length > 0 && (
        <div className="space-y-4">
          {filteredSales.map((sale) => {
            const countdownMeta = getCountdownTargetForSale(sale)
            const stockSummary = getStockSummaryText(sale)
            const activeItemsCount = sale.items.filter((item) => item.is_active).length

            return (
              <article
                key={sale.id}
                className="overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SaleStatusBadge sale={sale} />

                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    loading={duplicatingId === sale.id && duplicateMutation.isPending}
                    disabled={duplicateMutation.isPending}
                    onClick={() => handleDuplicate(sale.id)}
                    className="text-brand-700 hover:bg-brand-50"
                  >
                    Duplicar venta
                  </Button>
                </div>

                <div className="mt-2">
                  <h2 className="text-lg font-bold leading-snug text-ink-900">{sale.title}</h2>
                  {countdownMeta && (
                    <p className="mt-1 text-xs font-semibold text-brand-700">
                      <Countdown
                        targetIso={countdownMeta.targetIso}
                        serverTimeIso={serverTimeIso}
                        prefix={countdownMeta.prefix}
                        expiredLabel={countdownMeta.expiredLabel}
                      />
                    </p>
                  )}
                </div>

                <dl className="mt-3 space-y-1.5 rounded-xl bg-canvas p-3 text-xs">
                  <div className="grid grid-cols-[84px_1fr] gap-2">
                    <dt className="font-bold uppercase tracking-wide text-ink-500">Horario</dt>
                    <dd className="font-semibold text-ink-900">
                      {formatEcuadorSaleSchedule(sale.starts_at, sale.ends_at)}
                    </dd>
                  </div>
                  <div className="grid grid-cols-[84px_1fr] gap-2">
                    <dt className="font-bold uppercase tracking-wide text-ink-500">Ubicación</dt>
                    <dd className="font-semibold text-ink-900">{sale.location_text}</dd>
                  </div>
                  <div className="grid grid-cols-[84px_1fr] gap-2">
                    <dt className="font-bold uppercase tracking-wide text-ink-500">Stock</dt>
                    <dd
                      className={[
                        'font-semibold',
                        stockSummary.tone === 'low'
                          ? 'text-stock-low'
                          : stockSummary.tone === 'empty'
                            ? 'text-stock-empty'
                            : 'text-stock-available',
                      ].join(' ')}
                    >
                      {stockSummary.label} ({activeItemsCount}{' '}
                      {activeItemsCount === 1 ? 'producto' : 'productos'})
                    </dd>
                  </div>
                  <div className="grid grid-cols-[84px_1fr] gap-2">
                    <dt className="font-bold uppercase tracking-wide text-ink-500">Pago</dt>
                    <dd className="font-semibold text-ink-900">
                      {formatPaymentMethods(sale.accepted_payment_methods)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 pt-1">
                  <Link
                    to={`/seller/sales/${sale.id}`}
                    className={[
                      'inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-bold transition-colors',
                      sale.status === 'DRAFT'
                        ? 'bg-brand-700 text-white hover:bg-brand-900'
                        : 'border border-brand-700 bg-surface text-brand-700 hover:bg-brand-50',
                    ].join(' ')}
                  >
                    {sale.status === 'DRAFT' ? 'Continuar borrador y publicar' : 'Gestionar venta'}
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
