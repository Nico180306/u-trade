import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, EmptyState, PageHero, Skeleton } from '../../../shared/components'
import { AnimatedList } from '../../../shared/components/AnimatedList'
import { QrCodeIcon } from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useHealth } from '../../auth/hooks'
import { SellerPushPromptCard } from '../../notifications'
import { PickupQrScannerModal } from '../../qr-validation'
import { useMySellerProfile } from '../../seller-onboarding/api'
import { useDuplicateSellerSale, useSellerSales, type Sale } from '../api'
import { useSellerPendingReservations } from '../useSellerPendingReservations'
import { ActiveSaleCard } from '../components/dashboard/ActiveSaleCard'
import { ClosedSaleRow } from '../components/dashboard/ClosedSaleRow'
import { NewSaleFab } from '../components/dashboard/NewSaleFab'
import { SalesFilterChips, type SalesFilterKey } from '../components/dashboard/SalesFilterChips'
import { SalesMetrics } from '../components/dashboard/SalesMetrics'
import { SellerHeader } from '../components/dashboard/SellerHeader'
import { getSaleGroup, getSaleUnits, type SaleGroup } from '../components/dashboard/sellerSaleDisplay'

function matchesFilter(sale: Sale, filter: SalesFilterKey): boolean {
  return filter === 'ALL' || getSaleGroup(sale) === filter
}

const GROUP_TITLES: Record<SaleGroup, string> = {
  LIVE: 'Activas',
  DRAFT: 'Borradores',
  ARCHIVED: 'Anteriores',
}
const GROUP_ORDER: SaleGroup[] = ['LIVE', 'DRAFT', 'ARCHIVED']

function SalesSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
      <span className="sr-only">Cargando tus ventas…</span>
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-10 w-3/4 rounded-full" />
      <Skeleton className="h-80 w-full rounded-3xl" />
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-20 w-full rounded-2xl" />
    </div>
  )
}

export function SellerSalesPage() {
  usePageTitle('Mis ventas')
  const navigate = useNavigate()
  const [activeFilter, setActiveFilter] = useState<SalesFilterKey>('ALL')
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)
  const [scannerSaleId, setScannerSaleId] = useState<string | null>(null)

  const sellerProfileQuery = useMySellerProfile()
  const salesQuery = useSellerSales()
  const sellerPending = useSellerPendingReservations(true)
  const healthQuery = useHealth()
  const duplicateMutation = useDuplicateSellerSale()

  const sales = useMemo(() => salesQuery.data ?? [], [salesQuery.data])
  // Ventas publicadas en curso o en conciliación: permiten validar entregas con QR en 1 toque.
  const primaryScannableSale = useMemo(
    () =>
      sales.find((sale) => sale.status === 'PUBLISHED' && sale.phase === 'ACTIVE') ??
      sales.find((sale) => sale.status === 'PUBLISHED' && sale.phase === 'RECONCILING') ??
      null,
    [sales],
  )
  const hasActiveSale = useMemo(
    () => sales.some((sale) => sale.status === 'PUBLISHED' && sale.phase === 'ACTIVE'),
    [sales],
  )
  const filteredSales = useMemo(
    () => sales.filter((sale) => matchesFilter(sale, activeFilter)),
    [sales, activeFilter],
  )

  const filterCounts = useMemo(
    () => ({
      ALL: sales.length,
      LIVE: sales.filter((sale) => matchesFilter(sale, 'LIVE')).length,
      DRAFT: sales.filter((sale) => matchesFilter(sale, 'DRAFT')).length,
      ARCHIVED: sales.filter((sale) => matchesFilter(sale, 'ARCHIVED')).length,
    }),
    [sales],
  )

  // Métricas de las ventas activas (en curso, próximas y en conciliación).
  const metrics = useMemo(() => {
    const live = sales.filter((sale) => getSaleGroup(sale) === 'LIVE')
    return live.reduce(
      (totals, sale) => {
        const units = getSaleUnits(sale)
        return {
          activeSales: totals.activeSales + 1,
          availableUnits: totals.availableUnits + units.available,
          reservedUnits: totals.reservedUnits + units.reserved,
        }
      },
      { activeSales: 0, availableUnits: 0, reservedUnits: 0 },
    )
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
  const groups = GROUP_ORDER.map((group) => ({
    group,
    sales: filteredSales.filter((sale) => getSaleGroup(sale) === group),
  })).filter((entry) => entry.sales.length > 0)

  let staggerIndex = 0
  const nextStagger = () => ({ animationDelay: `${Math.min(staggerIndex++, 5) * 60}ms` })

  return (
    <div className="space-y-5 pb-16">
      {profile ? (
        <SellerHeader ventureName={profile.venture_name} logoUrl={profile.logo_url} />
      ) : (
        <PageHero title="Mis ventas" />
      )}

      {primaryScannableSale && (
        <section
          aria-label="Acceso rápido de entrega"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-700/15 bg-surface px-4 py-3 shadow-soft"
        >
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-700">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${primaryScannableSale.phase === 'ACTIVE' ? 'live-dot bg-feedback-success' : 'bg-accent-500'}`}
              />
              {primaryScannableSale.phase === 'ACTIVE' ? 'Venta en curso' : 'En conciliación'}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-ink-900">
              {primaryScannableSale.title}
            </p>
            {(sellerPending.pendingCountBySaleId[primaryScannableSale.id] ?? 0) > 0 && (
              <Link
                to={`/seller/sales/${primaryScannableSale.id}?tab=reservations`}
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 underline underline-offset-4"
              >
                {sellerPending.pendingCountBySaleId[primaryScannableSale.id]}{' '}
                {sellerPending.pendingCountBySaleId[primaryScannableSale.id] === 1
                  ? 'reserva pendiente de entrega'
                  : 'reservas pendientes de entrega'}
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setScannerSaleId(primaryScannableSale.id)}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-2xl bg-brand-solid px-4 text-sm font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
          >
            <QrCodeIcon aria-hidden="true" className="h-4 w-4" />
            Escanear QR
          </button>
        </section>
      )}

      <SellerPushPromptCard hasActiveSale={hasActiveSale} />

      {salesQuery.isPending ? (
        <SalesSkeleton />
      ) : salesQuery.isError ? (
        <Alert variant="error" title="No pudimos cargar tus ventas">
          <p>{getErrorMessage(salesQuery.error)}</p>
          <Button type="button" variant="secondary" size="md" className="mt-3" onClick={() => void salesQuery.refetch()}>
            Reintentar
          </Button>
        </Alert>
      ) : (
        <>
          {sales.length > 0 && <SalesMetrics {...metrics} />}

          {/* Hermano directo de la lista (no dentro de otro bloque): así queda fijo bajo el header al bajar. */}
          {sales.length > 0 && (
            <div className="sticky top-[var(--header-h)] z-20 -mx-4 bg-canvas/85 px-4 py-2 backdrop-blur-md">
              <SalesFilterChips value={activeFilter} counts={filterCounts} onChange={setActiveFilter} />
            </div>
          )}

          {duplicateMutation.isError && <Alert variant="error">{getErrorMessage(duplicateMutation.error)}</Alert>}

          {filteredSales.length === 0 ? (
            <EmptyState
              tone="green"
              title={sales.length === 0 ? 'Tu primera venta te espera' : 'Nada en este filtro'}
              description={
                sales.length === 0
                  ? 'Crea una venta, súbele fotos y empieza a recibir reservas en el campus.'
                  : 'Prueba otro filtro o crea una venta para tu próxima jornada.'
              }
              actions={
                <>
                  <Link
                    to="/seller/sales/new"
                    className="inline-flex h-12 items-center justify-center rounded-2xl bg-brand-solid px-5 text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
                  >
                    Crear venta
                  </Link>
                  {activeFilter !== 'ALL' && (
                    <Button type="button" variant="ghost" onClick={() => setActiveFilter('ALL')}>
                      Ver todas
                    </Button>
                  )}
                </>
              }
            />
          ) : (
            groups.map(({ group, sales: groupSales }) => (
              <section key={group} aria-labelledby={`group-${group}`} className="space-y-3">
                <h2 id={`group-${group}`} className="text-[13px] font-semibold text-ink-500">
                  {GROUP_TITLES[group]}
                </h2>
                <AnimatedList className={group === 'LIVE' ? 'space-y-4' : 'space-y-2'}>
                  {groupSales.map((sale) => {
                    const isDuplicating = duplicatingId === sale.id && duplicateMutation.isPending
                    return (
                      <li key={sale.id} className="card-enter" style={nextStagger()}>
                        {group === 'LIVE' ? (
                          <ActiveSaleCard
                            sale={sale}
                            serverTime={serverTimeIso}
                            pendingReservationsCount={sellerPending.pendingCountBySaleId[sale.id] ?? 0}
                            onDuplicate={() => handleDuplicate(sale.id)}
                            duplicating={isDuplicating}
                            duplicateDisabled={duplicateMutation.isPending}
                            onScanQr={
                              sale.status === 'PUBLISHED' && (sale.phase === 'ACTIVE' || sale.phase === 'RECONCILING')
                                ? () => setScannerSaleId(sale.id)
                                : undefined
                            }
                          />
                        ) : (
                          <ClosedSaleRow
                            sale={sale}
                            onDuplicate={() => handleDuplicate(sale.id)}
                            duplicating={isDuplicating}
                            duplicateDisabled={duplicateMutation.isPending}
                          />
                        )}
                      </li>
                    )
                  })}
                </AnimatedList>
              </section>
            ))
          )}
        </>
      )}

      <NewSaleFab />

      {scannerSaleId && (
        <PickupQrScannerModal
          open
          onClose={() => setScannerSaleId(null)}
          saleId={scannerSaleId}
        />
      )}
    </div>
  )
}
