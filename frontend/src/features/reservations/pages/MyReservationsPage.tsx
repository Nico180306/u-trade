import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, EmptyState } from '../../../shared/components'
import { SegmentedTabs } from '../../../shared/components/SegmentedTabs'
import { AnimatedList } from '../../../shared/components/AnimatedList'
import { useOnlineStatus } from '../../../shared/hooks/useOnlineStatus'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { useCurrentUser } from '../../auth/hooks'
import { useMyReservations, type Reservation } from '../api'
import { OrderCard } from '../components/OrderCard'
import { OrderCardSkeleton } from '../components/OrderCardSkeleton'
import { OrderHistoryCard } from '../components/OrderHistoryCard'
import { OrdersHeader } from '../components/OrdersHeader'
import { hasOfflineQrTicket } from '../offlineCache'
import { isPickupSoon } from '../orderSummary'

type ReservationsTab = 'active' | 'history'

const PANEL_ID = 'panel-reservations'

export function MyReservationsPage() {
  usePageTitle('Mis pedidos')
  const [activeTab, setActiveTab] = useState<ReservationsTab>('active')
  const isOnline = useOnlineStatus()
  const { data: user } = useCurrentUser()
  const reservationsQuery = useMyReservations()
  const isShowingOfflineCache = Boolean(reservationsQuery.data?.offlineCached)
  const offlineCachedAt = reservationsQuery.data?.offlineCachedAt ?? null
  const serverTimeIso = reservationsQuery.data?.server_time ?? null
  // Un minuto basta: las frases ("Retira antes de las 23:00", "Retiro próximo") no necesitan segundos.
  const { nowMs } = useServerClock(serverTimeIso, 60_000)

  const { activeList, historyList } = useMemo(() => {
    const all = reservationsQuery.data?.results ?? []
    const active: Reservation[] = []
    const history: Reservation[] = []
    for (const reservation of all) {
      if (reservation.status === 'CONFIRMED') {
        active.push(reservation)
      } else {
        history.push(reservation)
      }
    }
    return { activeList: active, historyList: history }
  }, [reservationsQuery.data?.results])

  // Los retiros de las próximas 2 horas van primero; el resto conserva el orden del servidor.
  const sortedActiveList = useMemo(() => {
    const soon = activeList.filter((reservation) => isPickupSoon(reservation, nowMs))
    const later = activeList.filter((reservation) => !isPickupSoon(reservation, nowMs))
    return [...soon, ...later]
  }, [activeList, nowMs])

  const isActiveTab = activeTab === 'active'
  const visibleList = isActiveTab ? sortedActiveList : historyList

  // v1.0.1: anuncio para lectores de pantalla al cargar o cambiar de pestaña.
  const statusAnnouncement = reservationsQuery.isPending
    ? 'Cargando tus pedidos…'
    : reservationsQuery.isError
      ? ''
      : visibleList.length === 0
        ? isActiveTab
          ? 'No tienes reservas activas.'
          : 'No tienes pedidos en tu historial.'
        : `${visibleList.length} ${visibleList.length === 1 ? 'pedido' : 'pedidos'} en ${isActiveTab ? 'activas' : 'historial'}.`

  return (
    <div className="space-y-4">
      <OrdersHeader title="Mis pedidos" subtitle="Horarios en hora de Ecuador (UTC-5)" />

      <div className="sticky top-[var(--header-h)] z-20 -mx-4 bg-canvas/85 px-4 py-2 backdrop-blur-md">
        <SegmentedTabs
          ariaLabel="Filtrar mis pedidos"
          panelId={PANEL_ID}
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: 'active', label: 'Activas', count: activeList.length, id: 'tab-active-reservations' },
            { value: 'history', label: 'Historial', count: historyList.length, id: 'tab-history-reservations' },
          ]}
        />
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </p>

      {isShowingOfflineCache && (
        <Alert variant="warning" title="Modo sin conexión · Copia local">
          <p>
            Mostrando tus reservas activas guardadas en este dispositivo para que puedas abrir tu
            ticket QR sin internet.
            {offlineCachedAt && (
              <> Última sincronización: {formatEcuadorDateTime(offlineCachedAt)} (hora Ecuador).</>
            )}
          </p>
        </Alert>
      )}

      {reservationsQuery.isPending ? (
        <div className="space-y-4" aria-busy="true" aria-label="Cargando pedidos">
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </div>
      ) : reservationsQuery.isError ? (
        <Alert
          variant={isOnline ? 'error' : 'warning'}
          title={isOnline ? 'No pudimos cargar tus pedidos' : 'Sin conexión y sin tickets guardados'}
        >
          <p>
            {isOnline
              ? getErrorMessage(reservationsQuery.error)
              : 'No encontramos reservas activas guardadas en este dispositivo. Cuando recuperes conexión a internet, abre tu reserva para guardar el QR localmente.'}
          </p>
          <div className="mt-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => void reservationsQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        </Alert>
      ) : (
        <section
          id={PANEL_ID}
          role="tabpanel"
          tabIndex={0}
          aria-labelledby={isActiveTab ? 'tab-active-reservations' : 'tab-history-reservations'}
        >
          {visibleList.length === 0 ? (
            <EmptyState
              tone="peach"
              title={isActiveTab ? 'Aún no tienes pedidos' : 'Tu historial está vacío'}
              description={
                isActiveTab
                  ? 'Reserva en una venta del campus y aquí tendrás tu código de retiro.'
                  : 'Aquí verás tus pedidos entregados, cancelados o no retirados.'
              }
              actions={
                <Link
                  to="/"
                  className="inline-flex h-12 items-center justify-center rounded-2xl bg-brand-solid px-5 text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
                >
                  Explorar ventas
                </Link>
              }
            />
          ) : (
            // key por pestaña: al cambiar de pestaña las tarjetas vuelven a aparecer escalonadas.
            <AnimatedList key={activeTab} className="space-y-4">
              {visibleList.map((reservation, index) => (
                <li
                  key={reservation.id}
                  className="card-enter"
                  style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}
                >
                  {isActiveTab ? (
                    <OrderCard
                      reservation={reservation}
                      nowMs={nowMs}
                      highlightSoon={isPickupSoon(reservation, nowMs)}
                      availableOffline={Boolean(user?.id && hasOfflineQrTicket(user.id, reservation.id))}
                    />
                  ) : (
                    <OrderHistoryCard reservation={reservation} nowMs={nowMs} />
                  )}
                </li>
              ))}
            </AnimatedList>
          )}
        </section>
      )}
    </div>
  )
}
