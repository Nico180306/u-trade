import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, EmptyState, Skeleton } from '../../../shared/components'
import { AnimatedList } from '../../../shared/components/AnimatedList'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useHealth } from '../../auth/hooks'
import { useMySellerProfile } from '../../seller-onboarding/api'
import { useDuplicateSellerSale, useSellerSales, type Sale } from '../api'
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

  const sellerProfileQuery = useMySellerProfile()
  const salesQuery = useSellerSales()
  const healthQuery = useHealth()
  const duplicateMutation = useDuplicateSellerSale()

  const sales = useMemo(() => salesQuery.data ?? [], [salesQuery.data])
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
      {profile && <SellerHeader ventureName={profile.venture_name} logoUrl={profile.logo_url} />}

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

          <h1 className="font-display text-[22px] leading-tight font-bold tracking-tight text-ink-900">Mis ventas</h1>
          {/* Hermano directo de la lista (no dentro de otro bloque): así queda fijo bajo el header al bajar. */}
          {sales.length > 0 && (
            <div className="sticky top-[var(--header-h)] z-20 -mx-4 -mt-3 bg-canvas/85 px-4 py-2 backdrop-blur-md">
              <SalesFilterChips value={activeFilter} counts={filterCounts} onChange={setActiveFilter} />
            </div>
          )}

          {duplicateMutation.isError && <Alert variant="error">{getErrorMessage(duplicateMutation.error)}</Alert>}

          {filteredSales.length === 0 ? (
            <EmptyState
              title={sales.length === 0 ? 'Todavía no tienes ventas' : 'Aún no tienes ventas aquí'}
              description={
                sales.length === 0
                  ? 'Crea tu primera venta, agrega tus productos con foto y publícala para recibir reservas en el campus.'
                  : 'Prueba otro filtro o crea una venta para tu siguiente jornada.'
              }
              actions={
                <>
                  <Link
                    to="/seller/sales/new"
                    className="inline-flex h-12 items-center justify-center rounded-2xl bg-brand-700 px-5 text-base font-semibold text-white transition duration-150 hover:bg-brand-900 active:scale-[0.98]"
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
                            onDuplicate={() => handleDuplicate(sale.id)}
                            duplicating={isDuplicating}
                            duplicateDisabled={duplicateMutation.isPending}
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
    </div>
  )
}
