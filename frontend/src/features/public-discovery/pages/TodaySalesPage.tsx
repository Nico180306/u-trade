import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCurrentUser } from '../../auth/hooks'
import { Alert, Button, EmptyState } from '../../../shared/components'
import { SearchIcon, XIcon } from '../../../shared/components/icons'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { usePublicSales } from '../api'
import { PAYMENT_LABELS } from '../paymentLabels'
import { PublicSaleCard } from '../components/PublicSaleCard'
import { PublicSaleCardSkeleton } from '../components/PublicSaleCardSkeleton'
import type { PublicPaymentMethod, PublicSalePhase, PublicSaleSummary } from '../api'

type PhaseFilter = 'ALL' | PublicSalePhase

const PHASE_FILTERS: Array<{ value: PhaseFilter; label: string }> = [
  { value: 'ALL', label: 'Todas' },
  { value: 'ACTIVE', label: 'En curso' },
  { value: 'UPCOMING', label: 'Próximas' },
]

const PAYMENT_FILTERS = Object.keys(PAYMENT_LABELS) as PublicPaymentMethod[]

function normalizeForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

function matchesSearch(sale: PublicSaleSummary, query: string): boolean {
  if (!query) return true
  const haystack = normalizeForSearch(`${sale.title} ${sale.seller.venture_name} ${sale.location_text}`)
  return haystack.includes(query)
}

export function TodaySalesPage() {
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('ALL')
  const [searchText, setSearchText] = useState('')
  const [paymentFilter, setPaymentFilter] = useState<PublicPaymentMethod[]>([])
  const [onlyInStock, setOnlyInStock] = useState(false)
  const { data: user } = useCurrentUser()
  const salesQuery = usePublicSales({
    scope: 'today',
    phase: phaseFilter === 'ALL' ? undefined : phaseFilter,
  })

  const normalizedQuery = normalizeForSearch(searchText.trim())
  const hasLocalFilters = Boolean(normalizedQuery) || paymentFilter.length > 0 || onlyInStock

  // Búsqueda, pago y stock se filtran sobre la lista ya descargada: el endpoint público solo acepta fase.
  const visibleSales = useMemo(() => {
    const sales = salesQuery.data?.results ?? []
    return sales.filter(
      (sale) =>
        matchesSearch(sale, normalizedQuery) &&
        (paymentFilter.length === 0 ||
          paymentFilter.some((method) => sale.accepted_payment_methods.includes(method))) &&
        (!onlyInStock || sale.total_available_stock > 0),
    )
  }, [salesQuery.data, normalizedQuery, paymentFilter, onlyInStock])

  function togglePayment(method: PublicPaymentMethod) {
    setPaymentFilter((current) =>
      current.includes(method) ? current.filter((value) => value !== method) : [...current, method],
    )
  }

  function clearLocalFilters() {
    setSearchText('')
    setPaymentFilter([])
    setOnlyInStock(false)
  }

  const chipClass = (isSelected: boolean) =>
    [
      'inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-full border px-3 text-sm font-semibold transition-colors',
      isSelected
        ? 'border-brand-700 bg-brand-700 text-white'
        : 'border-line bg-surface text-ink-700 hover:border-ink-500',
    ].join(' ')

  return (
    <div className="space-y-5">
      <header>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Hoy en el campus</p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink-900">Ventas de hoy</h1>
          {user && !user.is_seller && (
            <Link
              to="/become-seller"
              className="mt-1 hidden min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-4 sm:inline-flex"
            >
              Quiero vender en U-Trade
            </Link>
          )}
        </div>
      </header>

      <section aria-label="Filtros" className="space-y-3">
        <label className="relative block">
          <span className="sr-only">Buscar ventas</span>
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-500" />
          <input
            type="search"
            enterKeyHint="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Buscar comida, vendedor o lugar"
            className="min-h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-3.5 text-base text-ink-900 placeholder:text-ink-500/70 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </label>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1" role="group" aria-label="Filtrar ventas por fase">
          {PHASE_FILTERS.map((option) => {
            const isSelected = phaseFilter === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setPhaseFilter(option.value)}
                className={[
                  'min-h-10 cursor-pointer rounded-lg px-2 text-sm font-semibold transition-colors',
                  isSelected ? 'bg-surface text-ink-900 shadow-xs' : 'text-ink-700 hover:text-ink-900',
                ].join(' ')}
              >
                {option.label}
              </button>
            )
          })}
        </div>

        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
          role="group"
          aria-label="Filtrar por pago y disponibilidad"
        >
          <button
            type="button"
            aria-pressed={onlyInStock}
            onClick={() => setOnlyInStock((value) => !value)}
            className={chipClass(onlyInStock)}
          >
            Con stock
          </button>
          {PAYMENT_FILTERS.map((method) => (
            <button
              key={method}
              type="button"
              aria-pressed={paymentFilter.includes(method)}
              onClick={() => togglePayment(method)}
              className={chipClass(paymentFilter.includes(method))}
            >
              {PAYMENT_LABELS[method]}
            </button>
          ))}
        </div>

        {salesQuery.isSuccess && (
          <div className="flex min-h-9 items-center justify-between gap-3 text-sm text-ink-700" aria-live="polite">
            <span>
              {visibleSales.length === 1 ? '1 venta' : `${visibleSales.length} ventas`}
              {hasLocalFilters && ` de ${salesQuery.data.results.length}`}
            </span>
            {hasLocalFilters && (
              <button
                type="button"
                onClick={clearLocalFilters}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 font-semibold text-brand-700 hover:bg-brand-50"
              >
                <XIcon className="h-4 w-4" />
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </section>

      {salesQuery.isPending ? (
        <div className="space-y-4" aria-busy="true" aria-label="Cargando ventas">
          <PublicSaleCardSkeleton />
          <PublicSaleCardSkeleton />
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
          title="No hay ventas activas o próximas para hoy"
          description="Vuelve a revisar más tarde. Las ventas disponibles se actualizan cada 30 segundos."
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
        <div className="space-y-4">
          {visibleSales.map((sale) => (
            <PublicSaleCard key={sale.id} sale={sale} serverTime={salesQuery.data.server_time} />
          ))}
        </div>
      )}
    </div>
  )
}
