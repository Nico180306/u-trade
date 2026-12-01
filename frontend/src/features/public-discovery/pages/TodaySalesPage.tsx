import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuthModal } from '../../../app/authModalContext'
import { useCurrentUser } from '../../auth/hooks'
import { Alert, Button, Skeleton } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { usePublicSales } from '../api'
import { PublicSaleCard } from '../components/PublicSaleCard'
import type { PublicSalePhase } from '../api'

type FilterValue = 'ALL' | PublicSalePhase

const FILTERS: Array<{ value: FilterValue; label: string }> = [
  { value: 'ALL', label: 'Todas' },
  { value: 'ACTIVE', label: 'En curso' },
  { value: 'UPCOMING', label: 'Próximas' },
]

export function TodaySalesPage() {
  const [filter, setFilter] = useState<FilterValue>('ALL')
  const { openAuthModal } = useAuthModal()
  const { data: user } = useCurrentUser()
  const salesQuery = usePublicSales({
    scope: 'today',
    phase: filter === 'ALL' ? undefined : filter,
  })

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Hoy en el campus</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink-900">Ventas de hoy</h1>
          {user && !user.is_seller && (
            <Link
              to="/become-seller"
              className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-4"
            >
              Quiero vender en U-Trade
            </Link>
          )}
        </div>
        {user ? (
          <Link
            to={user.is_seller ? '/seller/sales' : '/profile'}
            className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink-900"
          >
            {user.is_seller ? 'Mis ventas' : 'Mi perfil'}
          </Link>
        ) : (
          <Button size="md" variant="secondary" onClick={() => openAuthModal('login')}>
            Iniciar sesión
          </Button>
        )}
      </header>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Filtrar ventas por fase">
        {FILTERS.map((option) => {
          const isSelected = filter === option.value
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setFilter(option.value)}
              className={[
                'min-h-11 rounded-xl border px-2 text-sm font-semibold transition-colors',
                isSelected
                  ? 'border-brand-700 bg-brand-700 text-white'
                  : 'border-line bg-surface text-ink-700 hover:bg-canvas',
              ].join(' ')}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      {salesQuery.isPending ? (
        <div className="space-y-4" aria-label="Cargando ventas">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : salesQuery.isError ? (
        <Alert variant="error" title="No pudimos cargar las ventas">
          <p>{getErrorMessage(salesQuery.error)}</p>
          <Button
            className="mt-3"
            variant="secondary"
            onClick={() => void salesQuery.refetch()}
          >
            Reintentar
          </Button>
        </Alert>
      ) : salesQuery.data.results.length === 0 ? (
        <section className="rounded-2xl border border-line bg-surface p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-canvas text-xl text-ink-500">
            ∅
          </div>
          <h2 className="mt-3 text-base font-bold text-ink-900">
            No hay ventas activas o próximas para hoy
          </h2>
          <p className="mt-1 text-sm text-ink-700">
            Vuelve a revisar más tarde. Las ventas disponibles se actualizan cada 30 segundos.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {salesQuery.data.results.map((sale) => (
            <PublicSaleCard
              key={sale.id}
              sale={sale}
              serverTime={salesQuery.data.server_time}
            />
          ))}
        </div>
      )}
    </div>
  )
}
