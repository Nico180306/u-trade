import { useEffect, useMemo, useRef } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { notify } from '../../shared/lib/notify'
import { SILENT_REFETCH_META } from '../../shared/lib/queryMeta'
import {
  listSellerSaleReservations,
  RESERVATIONS_QUERY_KEYS,
  SELLER_RESERVATIONS_POLL_MS,
} from '../reservations/api'
import { useSellerSales, type Sale } from './api'

/** Ventas publicadas que pueden tener reservas pendientes de entrega. */
export function isLiveSellerSale(sale: Sale): boolean {
  return (
    sale.status === 'PUBLISHED' &&
    (sale.phase === 'ACTIVE' || sale.phase === 'RECONCILING' || sale.phase === 'UPCOMING')
  )
}

function shouldRetrySellerReservationPoll(failureCount: number, error: unknown): boolean {
  if (
    error instanceof ApiError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
  ) {
    return false
  }
  return failureCount < 1
}

export interface LiveSalePendingEntry {
  sale: Sale
  confirmedCount: number
  isLoaded: boolean
}

export interface SellerPendingReservationsSummary {
  liveSales: Sale[]
  liveSalesWithCounts: LiveSalePendingEntry[]
  pendingCountBySaleId: Record<string, number>
  totalPendingCount: number
  isSalesLoaded: boolean
}

/**
 * Consulta y hace polling silencioso de las reservas confirmadas (pendientes de entrega)
 * de todas las ventas publicadas activas del vendedor autenticado.
 */
export function useSellerPendingReservations(enabled: boolean): SellerPendingReservationsSummary {
  const sellerSalesQuery = useSellerSales('PUBLISHED', enabled)

  const liveSales = useMemo(
    () => (sellerSalesQuery.data ?? []).filter(isLiveSellerSale),
    [sellerSalesQuery.data],
  )

  const reservationQueries = useQueries({
    queries: liveSales.map((sale) => ({
      queryKey: RESERVATIONS_QUERY_KEYS.sellerSaleList(sale.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => listSellerSaleReservations(sale.id, signal),
      enabled,
      refetchInterval: SELLER_RESERVATIONS_POLL_MS,
      refetchIntervalInBackground: false,
      meta: SILENT_REFETCH_META,
      retry: shouldRetrySellerReservationPoll,
    })),
  })

  const isSalesLoaded = sellerSalesQuery.data !== undefined

  // Firma estable basada en los datos cargados para no recalcular efectos sin cambios reales.
  const dataKey = reservationQueries
    .map((query, index) => {
      const saleId = liveSales[index]?.id ?? ''
      if (!query.data) return `${saleId}:`
      const confirmed = query.data.results.filter((item) => item.status === 'CONFIRMED').length
      return `${saleId}:${confirmed}`
    })
    .join('|')

  return useMemo(() => {
    const countsFromKey = new Map<string, number>()
    if (dataKey) {
      for (const segment of dataKey.split('|')) {
        const sep = segment.indexOf(':')
        if (sep === -1) continue
        const saleId = segment.slice(0, sep)
        const rawCount = segment.slice(sep + 1)
        if (saleId && rawCount !== '') {
          countsFromKey.set(saleId, Number(rawCount))
        }
      }
    }

    const pendingCountBySaleId: Record<string, number> = {}
    const liveSalesWithCounts: LiveSalePendingEntry[] = []
    let totalPendingCount = 0

    for (const sale of liveSales) {
      const loadedCount = countsFromKey.get(sale.id)
      const isLoaded = loadedCount !== undefined
      const confirmedCount = loadedCount ?? 0

      if (isLoaded) {
        pendingCountBySaleId[sale.id] = confirmedCount
        totalPendingCount += confirmedCount
      }
      liveSalesWithCounts.push({ sale, confirmedCount, isLoaded })
    }

    return {
      liveSales,
      liveSalesWithCounts,
      pendingCountBySaleId,
      totalPendingCount,
      isSalesLoaded,
    }
  }, [liveSales, dataKey, isSalesLoaded])
}

/**
 * Detecta aumentos en las reservas confirmadas tras el primer render cargado en memoria
 * y muestra un toast in-app con acción directa a la pestaña de reservas de la venta.
 */
export function useSellerNewReservationAlerts(
  userId: string | null | undefined,
  isSeller: boolean,
): SellerPendingReservationsSummary {
  const navigate = useNavigate()
  const enabled = Boolean(userId && isSeller)
  const summary = useSellerPendingReservations(enabled)
  const prevCountsRef = useRef<Map<string, number>>(new Map())
  const trackedUserRef = useRef<string | null>(null)

  useEffect(() => {
    if (!enabled || !userId) {
      prevCountsRef.current.clear()
      trackedUserRef.current = null
      return
    }

    if (trackedUserRef.current !== userId) {
      prevCountsRef.current.clear()
      trackedUserRef.current = userId
    }

    for (const entry of summary.liveSalesWithCounts) {
      if (!entry.isLoaded) continue

      const prevCount = prevCountsRef.current.get(entry.sale.id)
      if (prevCount === undefined) {
        // Primera carga en memoria: memorizar valor base sin disparar toast.
        prevCountsRef.current.set(entry.sale.id, entry.confirmedCount)
        continue
      }

      if (entry.confirmedCount > prevCount) {
        const delta = entry.confirmedCount - prevCount
        prevCountsRef.current.set(entry.sale.id, entry.confirmedCount)
        const targetPath = `/seller/sales/${entry.sale.id}?tab=reservations`
        const message =
          delta === 1
            ? `Tienes una nueva reserva en ${entry.sale.title}`
            : `Tienes ${delta} nuevas reservas en ${entry.sale.title}`
        notify.info(message, {
          actionLabel: 'Ver',
          onAction: () => navigate(targetPath),
        })
      } else if (entry.confirmedCount !== prevCount) {
        prevCountsRef.current.set(entry.sale.id, entry.confirmedCount)
      }
    }

    if (summary.isSalesLoaded) {
      const activeIds = new Set(summary.liveSales.map((sale) => sale.id))
      for (const trackedSaleId of prevCountsRef.current.keys()) {
        if (!activeIds.has(trackedSaleId)) {
          prevCountsRef.current.delete(trackedSaleId)
        }
      }
    }
  }, [enabled, userId, summary, navigate])

  return summary
}
