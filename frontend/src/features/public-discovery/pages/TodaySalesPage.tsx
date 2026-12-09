import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthModal } from '../../../app/authModalContext'
import { useCurrentUser } from '../../auth/hooks'
import { Alert, Button, EmptyState } from '../../../shared/components'
import { SearchIcon, XIcon } from '../../../shared/components/icons'
import { useHideOnScroll } from '../../../shared/hooks/useHideOnScroll'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { usePublicSales } from '../api'
import { PAYMENT_LABELS } from '../paymentLabels'
import { FilterChips, type FilterChipOption } from '../components/FilterChips'
import { SaleCard } from '../components/SaleCard'
import { SaleCardSkeleton } from '../components/SaleCardSkeleton'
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

/** Con esta cantidad de ventas o menos se muestra la invitación a vender bajo el feed. */
const FEW_SALES_THRESHOLD = 2

function pluralizeSales(count: number): string {
  return count === 1 ? '1 venta' : `${count} ventas`
}

export function TodaySalesPage() {
  usePageTitle('Catálogo')
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('ALL')
  const [searchText, setSearchText] = useState('')
  const [paymentFilter, setPaymentFilter] = useState<PublicPaymentMethod[]>([])
  const [onlyInStock, setOnlyInStock] = useState(false)
  const [onlyClosingSoon, setOnlyClosingSoon] = useState(false)
  const { data: user } = useCurrentUser()
  const { openAuthModal } = useAuthModal()
  const navigate = useNavigate()
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const scrolledDown = useHideOnScroll()
  const hideSearch = scrolledDown && !isSearchFocused
  const salesQuery = usePublicSales({
    scope: 'today',
    phase: phaseFilter === 'ALL' ? undefined : phaseFilter,
  })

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
      openAuthModal('login')
      return
    }
    navigate(user.is_seller ? '/seller/sales' : '/become-seller')
  }

  const createSaleAction = (
    <Button size="lg" className="rounded-2xl" onClick={goToCreateSale}>
      Crear una venta
    </Button>
  )

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] leading-tight font-bold tracking-tight text-ink-900">
            Ventas activas
          </h1>
          <p className="mt-0.5 text-sm text-ink-500" role="status" aria-live="polite">
            {subtitle}
          </p>
        </div>
        {hasLocalFilters ? (
          <button
            type="button"
            onClick={clearLocalFilters}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
          >
            <XIcon className="h-4 w-4" />
            Limpiar
          </button>
        ) : (
          user &&
          !user.is_seller && (
            <Link
              to="/become-seller"
              className="hidden min-h-11 shrink-0 items-center text-sm font-semibold text-brand-700 underline underline-offset-4 sm:inline-flex"
            >
              Quiero vender en U-Trade
            </Link>
          )
        )}
      </header>

      {/* Buscador + filtros fijos bajo el header. Al bajar, el bloque sube 56 px: el buscador
          queda detrás del header y los filtros siguen visibles. Solo transform (sin saltos de layout). */}
      <section
        aria-label="Buscar y filtrar"
        className={[
          'sticky top-[var(--header-h)] z-20 -mx-4 bg-canvas/85 px-4 pt-2 pb-1 backdrop-blur-md',
          'transition-transform duration-200 ease-out',
          hideSearch ? '-translate-y-14' : 'translate-y-0',
        ].join(' ')}
      >
        <label
          className={`relative block transition-opacity duration-200 ${hideSearch ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
        >
          <span className="sr-only">Buscar ventas</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-ink-500" />
          <input
            type="search"
            enterKeyHint="search"
            value={searchText}
            tabIndex={hideSearch ? -1 : undefined}
            onChange={(event) => setSearchText(event.target.value)}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            placeholder="Buscar comida, vendedor o lugar"
            className="h-11 w-full rounded-2xl border border-line-strong bg-surface pr-4 pl-10 text-[15px] text-ink-900 shadow-soft placeholder:text-ink-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 focus:outline-none"
          />
        </label>

        <div className="mt-2">
          <FilterChips label="Filtrar ventas" options={filterOptions} />
        </div>
      </section>

      {salesQuery.isPending ? (
        <div className="space-y-5" aria-busy="true" aria-label="Cargando ventas">
          <SaleCardSkeleton />
          <SaleCardSkeleton />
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
          title="Aún no hay ventas activas"
          description="Cuando alguien publique una venta para hoy, aparecerá aquí. ¿Tienes algo que ofrecer?"
          actions={createSaleAction}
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
          <ul className="space-y-5">
            {visibleSales.map((sale, index) => (
              <li key={sale.id} className="card-enter" style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}>
                <SaleCard sale={sale} serverTime={salesQuery.data.server_time} />
              </li>
            ))}
          </ul>
          {visibleSales.length <= FEW_SALES_THRESHOLD && <SellCta onCreateSale={goToCreateSale} />}
        </>
      )}
    </div>
  )
}
