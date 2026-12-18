import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, EmptyState, PageHero } from '../../../shared/components'
import { AnimatedList } from '../../../shared/components/AnimatedList'
import { HeartIcon } from '../../../shared/components/icons'
import { notify } from '../../../shared/lib/notify'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { useCurrentUser } from '../../auth/hooks'
import { isSaleUnavailableError, publicSaleDetailQueryOptions, type PublicSaleDetail } from '../api'
import { SaleTile, SaleTileSkeleton } from '../components/SaleTile'
import { removeSavedSale, restoreSavedSale, useSavedSaleIds } from '../favorites'
import { getShortTiming, type SaleTimingTone } from '../saleTiming'

/** Favoritos no necesita polling: el detalle de la venta sí lo conserva. */
const FAVORITES_STALE_MS = 60_000

/** Abiertas hoy → próximas → cerradas. Las no disponibles van aparte, al final. */
const GROUP_RANK: Record<SaleTimingTone, number> = { live: 0, urgent: 0, soon: 1, ended: 2 }

interface SavedEntry {
  id: string
  /** Posición en el almacenamiento: mayor = guardada más recientemente. */
  savedIndex: number
}

function pluralizeSaved(count: number): string {
  return count === 1 ? '1 venta guardada' : `${count} ventas guardadas`
}

const PRIMARY_LINK =
  'inline-flex min-h-12 items-center justify-center rounded-2xl bg-brand-solid px-5 text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]'

export function FavoritesPage() {
  usePageTitle('Favoritos')
  const { data: user, isPending: isUserPending } = useCurrentUser()
  const userId = user?.id ?? null
  const savedIds = useSavedSaleIds(userId)

  const queries = useQueries({
    queries: savedIds.map((id) => ({
      ...publicSaleDetailQueryOptions(id),
      refetchInterval: false as const,
      staleTime: FAVORITES_STALE_MS,
    })),
  })

  const serverTime = queries.find((query) => query.data)?.data?.server_time ?? null
  const { nowMs } = useServerClock(serverTime, 60_000)

  // Primera carga: alguna consulta aún no ha respondido nunca (ni datos ni error).
  const isFirstLoad = isUserPending || queries.some((query) => query.isPending && query.errorUpdateCount === 0)

  const { available, unavailable, failed } = useMemo(() => {
    const availableEntries: Array<SavedEntry & { sale: PublicSaleDetail; rank: number }> = []
    const unavailableEntries: SavedEntry[] = []
    const failedEntries: SavedEntry[] = []
    savedIds.forEach((id, savedIndex) => {
      const query = queries[savedIndex]
      if (!query) return
      if (query.data) {
        const timing = getShortTiming(query.data.phase, query.data.starts_at, query.data.ends_at, nowMs)
        availableEntries.push({ id, savedIndex, sale: query.data, rank: GROUP_RANK[timing.tone] })
      } else if (query.isError && isSaleUnavailableError(query.error)) {
        unavailableEntries.push({ id, savedIndex })
      } else if (query.errorUpdateCount > 0) {
        // 429, 5xx o sin red (también mientras se reintenta): nunca se presenta como venta inexistente.
        failedEntries.push({ id, savedIndex })
      }
    })
    availableEntries.sort((a, b) => a.rank - b.rank || b.savedIndex - a.savedIndex)
    unavailableEntries.sort((a, b) => b.savedIndex - a.savedIndex)
    return { available: availableEntries, unavailable: unavailableEntries, failed: failedEntries }
  }, [savedIds, queries, nowMs])

  const isRetrying = failed.some((entry) => queries[entry.savedIndex]?.isFetching)

  function handleRemove(saleId: string) {
    const index = removeSavedSale(saleId, userId)
    if (index === -1) return
    notify.undo('Quitada de favoritos', () => restoreSavedSale(saleId, index, userId))
  }

  function retryFailed() {
    failed.forEach((entry) => void queries[entry.savedIndex]?.refetch())
  }

  const hasFavorites = savedIds.length > 0

  return (
    <div className="space-y-5">
      <PageHero title="Favoritos" subtitle={hasFavorites ? pluralizeSaved(savedIds.length) : undefined} />

      {hasFavorites && <p className="-mt-2 text-xs text-ink-500">Tus favoritos se guardan solo en este dispositivo.</p>}

      {isFirstLoad && hasFavorites ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy="true" aria-label="Cargando favoritos">
          {savedIds.map((id) => (
            <SaleTileSkeleton key={id} />
          ))}
        </div>
      ) : isUserPending ? null : !hasFavorites ? (
        <EmptyState
          tone="mint"
          illustration={
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-surface shadow-soft">
              <HeartIcon className="h-9 w-9 fill-rose-500 text-rose-500" />
            </span>
          }
          title="Aún no tienes favoritos"
          description="Toca el corazón en una venta para guardarla aquí."
          actions={
            <Link to="/" className={PRIMARY_LINK}>
              Ver ventas de hoy
            </Link>
          }
        />
      ) : (
        <>
          {failed.length > 0 && (
            <Alert variant="error" title="No pudimos cargar algunos favoritos">
              <p>Inténtalo de nuevo en un momento. Tus favoritos siguen guardados.</p>
              <Button className="mt-3" variant="secondary" loading={isRetrying} onClick={retryFailed}>
                Reintentar
              </Button>
            </Alert>
          )}

          {(available.length > 0 || unavailable.length > 0) && (
            <AnimatedList className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3">
              {available.map(({ id, sale }) => (
                <li key={id}>
                  <SaleTile sale={sale} serverTime={sale.server_time} onRemoveFavorite={() => handleRemove(id)} />
                </li>
              ))}
              {unavailable.map(({ id }) => (
                <li key={id}>
                  <div className="flex h-full flex-col justify-between gap-3 rounded-[24px] bg-surface p-4 shadow-soft ring-1 ring-line/70">
                    <div>
                      <p className="font-display text-[15px] font-semibold text-ink-900">Ya no está disponible</p>
                      <p className="mt-1 text-xs text-ink-500">La venta se cerró o fue retirada.</p>
                    </div>
                    <Button
                      variant="secondary"
                      fullWidth
                      aria-label="Quitar de favoritos la venta que ya no está disponible"
                      onClick={() => handleRemove(id)}
                    >
                      Quitar
                    </Button>
                  </div>
                </li>
              ))}
            </AnimatedList>
          )}
        </>
      )}
    </div>
  )
}
