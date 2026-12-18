import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthModal } from '../../../app/authModalContext'
import { useCurrentUser } from '../../auth/hooks'
import { Alert, Button, EmptyState, SectionHeading } from '../../../shared/components'
import { XIcon } from '../../../shared/components/icons'
import { useHideOnScroll } from '../../../shared/hooks/useHideOnScroll'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { useMyReservations } from '../../reservations'
import { PickupQrScannerModal } from '../../qr-validation'
import { useSellerPendingReservations } from '../../seller-sales/useSellerPendingReservations'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { usePublicSales } from '../api'
import { PAYMENT_LABELS } from '../paymentLabels'
import { FilterChips, type FilterChipOption } from '../components/FilterChips'
import { FeaturedCarousel } from '../components/FeaturedCarousel'
import { pickFeaturedSales } from '../featuredSales'
import { HomeHero } from '../components/HomeHero'
import { SaleTile, SaleTileSkeleton } from '../components/SaleTile'
import { SearchBar } from '../components/SearchBar'
import { SellCta } from '../components/SellCta'
import type { PublicPaymentMethod, PublicSalePhase, PublicSaleSummary } from '../api'

type PhaseFilter = 'ALL' | PublicSalePhase

const PHASE_FILTERS: Array<{ value: PhaseFilter; label: string }> = [
  { value: 'ALL', label: 'Todas' },
  { value: 'ACTIVE', label: 'En curso' },
  { value: 'UPCOMING', label: 'Próximas' },
]

const PAYMENT_FILTERS = Object.keys(PAYMENT_LABELS) as PublicPaymentMethod[]

/** "Cierran pronto": ventas en curso que terminan dentro de este margen. */
const CLOSING_SOON_MS = 2 * 60 * 60 * 1000
/** Con menos ventas, "Destacadas" repetiría casi todo el feed. */
const MIN_SALES_FOR_FEATURED = 6

function normalizeForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

function matchesSearch(sale: PublicSaleSummary, query: string): boolean {
  if (!query) return true
  const haystack = normalizeForSearch(`${sale.title} ${sale.seller.venture_name} ${sale.location_text}`)
  return haystack.includes(query)
}

function isClosingSoon(sale: PublicSaleSummary, serverNowMs: number): boolean {
  const endsMs = Date.parse(sale.ends_at)
  return sale.phase === 'ACTIVE' && Number.isFinite(endsMs) && endsMs - serverNowMs <= CLOSING_SOON_MS
}

function pluralizeSales(count: number): string {
  return count === 1 ? '1 venta' : `${count} ventas`
}

export function TodaySalesPage() {
  usePageTitle('Ventas de hoy')
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('ALL')
  const [searchText, setSearchText] = useState('')
  const [paymentFilter, setPaymentFilter] = useState<PublicPaymentMethod[]>([])
  const [onlyInStock, setOnlyInStock] = useState(false)
  const [onlyClosingSoon, setOnlyClosingSoon] = useState(false)
  const { data: user, isPending: isUserPending } = useCurrentUser()
  const { openAuthModal } = useAuthModal()
  const navigate = useNavigate()
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const [sellerScannerOpen, setSellerScannerOpen] = useState(false)
  const scrolledDown = useHideOnScroll()
  const hideSearch = scrolledDown && !isSearchFocused
  const salesQuery = usePublicSales({
    scope: 'today',
    phase: phaseFilter === 'ALL' ? undefined : phaseFilter,
  })
  // Conteos y foto del hero: siempre sobre todas las ventas del día (misma consulta que "Todas", sin duplicar).
  const overviewQuery = usePublicSales({ scope: 'today' })
  const feedHeadingRef = useRef<HTMLDivElement>(null)

  // Hero personal: conteos reales, el pedido con retiro próximo (si hay sesión) y el reloj del servidor.
  const myReservationsQuery = useMyReservations(Boolean(user))
  const sellerPending = useSellerPendingReservations(Boolean(user?.is_seller))
  const { nowMs } = useServerClock(overviewQuery.data?.server_time, 60_000)
  const sellerProfileId = user?.is_seller ? user.seller_profile_id : null

  const activeSellerSale = useMemo(() => {
    if (!user?.is_seller) return null
    const scannable = sellerPending.liveSales.filter(
      (sale) => sale.status === 'PUBLISHED' && (sale.phase === 'ACTIVE' || sale.phase === 'RECONCILING'),
    )
    const target =
      scannable.find((sale) => (sellerPending.pendingCountBySaleId[sale.id] ?? 0) > 0 && sale.phase === 'ACTIVE') ??
      scannable.find((sale) => (sellerPending.pendingCountBySaleId[sale.id] ?? 0) > 0) ??
      scannable.find((sale) => sale.phase === 'ACTIVE') ??
      scannable[0]
    if (!target || (target.phase !== 'ACTIVE' && target.phase !== 'RECONCILING')) return null
    const phase: 'ACTIVE' | 'RECONCILING' = target.phase === 'ACTIVE' ? 'ACTIVE' : 'RECONCILING'
    return {
      id: target.id,
      title: target.title,
      phase,
      pendingReservationsCount: sellerPending.pendingCountBySaleId[target.id] ?? 0,
    }
  }, [user?.is_seller, sellerPending.liveSales, sellerPending.pendingCountBySaleId])
  const greetingCounts = useMemo(() => {
    const sales = overviewQuery.data?.results
    if (!sales) return null
    return {
      active: sales.filter((sale) => sale.phase === 'ACTIVE').length,
      upcoming: sales.filter((sale) => sale.phase === 'UPCOMING').length,
    }
  }, [overviewQuery.data])

  const normalizedQuery = normalizeForSearch(searchText.trim())
  const hasLocalFilters = Boolean(normalizedQuery) || paymentFilter.length > 0 || onlyInStock || onlyClosingSoon

  // Búsqueda, pago, stock y "cierran pronto" se filtran sobre la lista ya descargada: el endpoint público solo acepta fase.
  const visibleSales = useMemo(() => {
    const sales = salesQuery.data?.results ?? []
    const serverNowMs = Date.parse(salesQuery.data?.server_time ?? '')
    return sales.filter(
      (sale) =>
        matchesSearch(sale, normalizedQuery) &&
        (paymentFilter.length === 0 ||
          paymentFilter.some((method) => sale.accepted_payment_methods.includes(method))) &&
        (!onlyInStock || sale.total_available_stock > 0) &&
        (!onlyClosingSoon || isClosingSoon(sale, serverNowMs)),
    )
  }, [salesQuery.data, normalizedQuery, paymentFilter, onlyInStock, onlyClosingSoon])

  function togglePayment(method: PublicPaymentMethod) {
    setPaymentFilter((current) =>
      current.includes(method) ? current.filter((value) => value !== method) : [...current, method],
    )
  }

  function clearLocalFilters() {
    setSearchText('')
    setPaymentFilter([])
    setOnlyInStock(false)
    setOnlyClosingSoon(false)
  }

  const filterOptions: FilterChipOption[] = [
    ...PHASE_FILTERS.map((option) => ({
      key: option.value,
      label: option.label,
      selected: phaseFilter === option.value,
      onToggle: () => setPhaseFilter(option.value),
    })),
    {
      key: 'closing-soon',
      label: 'Cierran pronto',
      selected: onlyClosingSoon,
      onToggle: () => setOnlyClosingSoon((value) => !value),
    },
    { key: 'in-stock', label: 'Con stock', selected: onlyInStock, onToggle: () => setOnlyInStock((value) => !value) },
    ...PAYMENT_FILTERS.map((method) => ({
      key: method,
      label: PAYMENT_LABELS[method],
      selected: paymentFilter.includes(method),
      onToggle: () => togglePayment(method),
    })),
  ]

  const totalSales = salesQuery.data?.results.length ?? 0
  const subtitle = salesQuery.isPending
    ? 'Buscando ventas en el campus…'
    : salesQuery.isError
      ? 'Ventas de hoy en el campus'
      : totalSales === 0
        ? 'Sin ventas por ahora'
        : hasLocalFilters
          ? `${visibleSales.length} de ${pluralizeSales(totalSales)} hoy en el campus`
          : `${pluralizeSales(totalSales)} hoy en el campus`

  // Mismo destino que "Vender" en la barra inferior.
  function goToCreateSale() {
    if (!user) {
      openAuthModal()
      return
    }
    navigate(user.is_seller ? '/seller/sales' : '/become-seller')
  }

  // Destacadas: solo con "Todas", sin búsqueda ni filtros y con 6 o más ventas. Con menos, el
  // carrusel repetiría casi todo el feed que va justo debajo.
  const featuredSales = useMemo(() => {
    const data = salesQuery.data
    if (!data || phaseFilter !== 'ALL' || hasLocalFilters || data.results.length < MIN_SALES_FOR_FEATURED) return []
    return pickFeaturedSales(data.results, Date.parse(data.server_time))
  }, [salesQuery.data, phaseFilter, hasLocalFilters])
  const showCarousel = featuredSales.length > 0

  // El saludo ya dice cuántas ventas hay; el subtítulo del feed queda para filtros o errores.
  const showFeedSubtitle = hasLocalFilters || overviewQuery.isError

  return (
    <div className="space-y-3">
      {/* 20 px hasta el buscador: 12 px del espacio + 8 px del bloque fijo. */}
      <HomeHero
        fullName={user ? (user.full_name ?? '') : null}
        isGuest={!isUserPending && user === null}
        onOpenAuth={openAuthModal}
        counts={greetingCounts}
        reservations={user ? (myReservationsQuery.data?.results ?? []) : []}
        activeSellerSale={activeSellerSale}
        onOpenSellerQr={() => setSellerScannerOpen(true)}
        nowMs={nowMs}
        isLoading={overviewQuery.isPending}
      />

      {/* Buscador + filtros fijos bajo el header. Al bajar, el bloque sube 56 px: el buscador
          queda detrás del header y los filtros siguen visibles. Solo transform (sin saltos de layout). */}
      <section
        aria-label="Buscar y filtrar"
        className={[
          'sticky top-[var(--header-h)] z-30 -mx-4 px-4 pt-2 pb-2 backdrop-blur-md',
          'transition-[transform,background-color,box-shadow] duration-200 ease-out',
          scrolledDown ? 'bg-canvas/90 shadow-[0_8px_16px_-12px_rgba(15,61,46,0.25)] dark:shadow-[0_8px_16px_-12px_rgba(0,0,0,0.6)]' : 'bg-canvas/70',
          hideSearch ? '-translate-y-14' : 'translate-y-0',
        ].join(' ')}
      >
        <SearchBar value={searchText} onChange={setSearchText} onFocusChange={setIsSearchFocused} hidden={hideSearch} />

        <div className="mt-2">
          <FilterChips label="Filtrar ventas" options={filterOptions} />
        </div>
      </section>

      {/* Sin skeleton propio: mientras carga no se sabe si habrá 6 ventas, y uno que aparece y se
          va movería el feed. La espera la cubre el skeleton del feed. */}
      {showCarousel && salesQuery.data && (
        <div id="destacadas" className="scroll-mt-[calc(var(--header-h)+7rem)] pt-1">
          <FeaturedCarousel
            sales={featuredSales}
            serverTime={salesQuery.data.server_time}
            sellerProfileId={sellerProfileId}
            pendingCountBySaleId={sellerPending.pendingCountBySaleId}
          />
        </div>
      )}

      <div ref={feedHeadingRef} className="scroll-mt-[calc(var(--header-h)+7rem)] pt-1">
        <SectionHeading
          eyebrow="Explora"
          title={showCarousel ? 'Todas las ventas' : 'Ventas de hoy'}
          subtitle={showFeedSubtitle ? subtitle : undefined}
          liveSubtitle
          actions={
            hasLocalFilters ? (
              <button
                type="button"
                onClick={clearLocalFilters}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <XIcon className="h-4 w-4" />
                Limpiar
              </button>
            ) : undefined
          }
        />
      </div>

      {salesQuery.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy="true" aria-label="Cargando ventas">
          <SaleTileSkeleton />
          <SaleTileSkeleton />
        </div>
      ) : salesQuery.isError ? (
        <Alert variant="error" title="No pudimos cargar las ventas">
          <p>{getErrorMessage(salesQuery.error)}</p>
          <Button className="mt-3" variant="secondary" onClick={() => void salesQuery.refetch()}>
            Reintentar
          </Button>
        </Alert>
      ) : salesQuery.data.results.length === 0 ? (
        <EmptyState
          title="Aún no hay ventas hoy"
          description="Cuando alguien publique una venta, aparecerá aquí."
          actions={
            <Button size="lg" className="rounded-2xl" onClick={goToCreateSale}>
              Crear una venta
            </Button>
          }
        />
      ) : visibleSales.length === 0 ? (
        <EmptyState
          title="Ninguna venta coincide con tus filtros"
          description="Prueba con otra palabra o quita algún filtro."
          actions={
            <Button variant="secondary" onClick={clearLocalFilters}>
              Limpiar filtros
            </Button>
          }
        />
      ) : (
        <>
          <ul className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3">
            {visibleSales.map((sale, index) => (
              <li key={sale.id} className="card-enter" style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}>
                <SaleTile
                  sale={sale}
                  serverTime={salesQuery.data.server_time}
                  isOwnSale={Boolean(sellerProfileId && sale.seller.id === sellerProfileId)}
                  pendingReservationsCount={sellerPending.pendingCountBySaleId[sale.id] ?? 0}
                />
              </li>
            ))}
          </ul>
          <div className="pt-3">
            <SellCta onCreateSale={goToCreateSale} isSeller={Boolean(user?.is_seller)} />
          </div>
        </>
      )}

      {activeSellerSale && (
        <PickupQrScannerModal
          open={sellerScannerOpen}
          onClose={() => setSellerScannerOpen(false)}
          saleId={activeSellerSale.id}
        />
      )}
    </div>
  )
}
