import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Countdown, Skeleton } from '../../../shared/components'
import { useOnlineStatus } from '../../../shared/hooks/useOnlineStatus'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useRovingTabs } from '../../../shared/hooks/useRovingTabIndex'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import {
  formatEcuadorDateTime,
  formatEcuadorSaleSchedule,
  formatUSD,
} from '../../../shared/utils/format'
import { useCurrentUser } from '../../auth/hooks'
import { useMyReservations, type Reservation } from '../api'
import { ReservationStatusBadge } from '../components/ReservationStatusBadge'
import { hasOfflineQrTicket } from '../offlineCache'
import { getReviewIneligibilityMessage } from '../../reviews/utils'
import {
  getReservationSaleCountdownMeta,
  getReservationStatusDisplay,
  MAX_ACTIVE_RESERVATIONS_PER_BUYER,
} from '../constants'

type ReservationsTab = 'active' | 'history'
const RESERVATIONS_TABS: readonly ReservationsTab[] = ['active', 'history']

function summarizeItems(reservation: Reservation): string {
  if (reservation.items.length === 0) {
    return 'Sin productos'
  }
  const preview = reservation.items
    .slice(0, 2)
    .map((line) => `${line.quantity}× ${line.item_name_snapshot}`)
    .join(', ')
  if (reservation.items.length > 2) {
    return `${preview} y ${reservation.items.length - 2} más`
  }
  return preview
}

export function MyReservationsPage() {
  usePageTitle('Mis pedidos')
  const [activeTab, setActiveTab] = useState<ReservationsTab>('active')
  const { setTabRef, handleTabKeyDown } = useRovingTabs(
    RESERVATIONS_TABS,
    activeTab,
    setActiveTab,
  )
  const isOnline = useOnlineStatus()
  const { data: user } = useCurrentUser()
  const reservationsQuery = useMyReservations()
  const isShowingOfflineCache = Boolean(reservationsQuery.data?.offlineCached)
  const offlineCachedAt = reservationsQuery.data?.offlineCachedAt ?? null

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

  const visibleList = activeTab === 'active' ? activeList : historyList
  const serverTimeIso = reservationsQuery.data?.server_time ?? null
  const statusAnnouncement = reservationsQuery.isPending
    ? 'Cargando tus pedidos…'
    : reservationsQuery.isError
      ? ''
      : visibleList.length === 0
        ? activeTab === 'active'
          ? 'No tienes reservas activas.'
          : 'No tienes pedidos en tu historial.'
        : `${visibleList.length} ${visibleList.length === 1 ? 'pedido' : 'pedidos'} en ${activeTab === 'active' ? 'activas' : 'historial'}.`

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-ink-900">Mis pedidos</h1>
            <p className="mt-1 text-sm text-ink-700">
              Consulta tus códigos de retiro, horarios en Ecuador (UTC-5) y el estado de cada
              reserva.
            </p>
          </div>
          {reservationsQuery.data && (
            <Badge variant={activeList.length >= MAX_ACTIVE_RESERVATIONS_PER_BUYER ? 'warning' : 'neutral'}>
              {activeList.length}/{MAX_ACTIVE_RESERVATIONS_PER_BUYER} activas
            </Badge>
          )}
        </div>

        {/* Tabs Activas / Historial */}
        <div
          role="tablist"
          aria-label="Filtrar mis pedidos"
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-canvas p-1"
        >
          <button
            ref={setTabRef('active')}
            type="button"
            role="tab"
            id="tab-active-reservations"
            aria-selected={activeTab === 'active'}
            aria-controls="panel-reservations"
            tabIndex={activeTab === 'active' ? 0 : -1}
            onClick={() => setActiveTab('active')}
            onKeyDown={handleTabKeyDown}
            className={[
              'min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
              activeTab === 'active'
                ? 'bg-surface text-ink-900 shadow-xs'
                : 'text-ink-700 hover:text-ink-900',
            ].join(' ')}
          >
            Activas ({activeList.length})
          </button>
          <button
            ref={setTabRef('history')}
            type="button"
            role="tab"
            id="tab-history-reservations"
            aria-selected={activeTab === 'history'}
            aria-controls="panel-reservations"
            tabIndex={activeTab === 'history' ? 0 : -1}
            onClick={() => setActiveTab('history')}
            onKeyDown={handleTabKeyDown}
            className={[
              'min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
              activeTab === 'history'
                ? 'bg-surface text-ink-900 shadow-xs'
                : 'text-ink-700 hover:text-ink-900',
            ].join(' ')}
          >
            Historial ({historyList.length})
          </button>
        </div>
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
        <div className="space-y-3" aria-busy="true" aria-label="Cargando pedidos">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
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
          id="panel-reservations"
          role="tabpanel"
          aria-labelledby={
            activeTab === 'active' ? 'tab-active-reservations' : 'tab-history-reservations'
          }
          tabIndex={0}
          className="space-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          {visibleList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface p-6 text-center shadow-xs">
              <h2 className="text-base font-bold text-ink-900">
                {activeTab === 'active'
                  ? 'No tienes reservas activas'
                  : 'Aún no tienes pedidos en tu historial'}
              </h2>
              <p className="mt-1.5 text-sm text-ink-700">
                {activeTab === 'active'
                  ? 'Cuando reserves en una venta del campus, tu código de retiro aparecerá aquí.'
                  : 'Aquí verás tus pedidos entregados, cancelados o liberados.'}
              </p>
              <div className="mt-4">
                <Link
                  to="/"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-900"
                >
                  Explorar ventas
                </Link>
              </div>
            </div>
          ) : (
            visibleList.map((reservation) => {
              const statusDisplay = getReservationStatusDisplay(
                reservation.status,
                reservation.cancellation_reason,
                'buyer',
              )
              const countdownMeta =
                reservation.status === 'CONFIRMED'
                  ? getReservationSaleCountdownMeta(reservation.sale)
                  : null
              const hasCachedQr =
                reservation.status === 'CONFIRMED' &&
                Boolean(user?.id && hasOfflineQrTicket(user.id, reservation.id))

              return (
                <article
                  key={reservation.id}
                  className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-sm font-extrabold tracking-wider text-white tabular-nums">
                      {reservation.public_code}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasCachedQr && (
                        <Badge variant="info">QR disponible sin conexión</Badge>
                      )}
                      <ReservationStatusBadge
                        status={reservation.status}
                        cancellationReason={reservation.cancellation_reason}
                        audience="buyer"
                      />
                    </div>
                  </div>

                  <div className="mt-3">
                    <h2 className="text-base font-bold text-ink-900">{reservation.sale.title}</h2>
                    <p className="mt-0.5 text-xs font-semibold text-brand-700">
                      {reservation.seller.venture_name}
                    </p>
                  </div>

                  <p className="mt-2 text-sm text-ink-700">{summarizeItems(reservation)}</p>

                  <dl className="mt-3 space-y-1.5 rounded-xl bg-canvas p-3 text-xs">
                    <div className="grid grid-cols-[76px_1fr] gap-2">
                      <dt className="font-bold uppercase tracking-wide text-ink-500">Horario</dt>
                      <dd className="font-semibold text-ink-900">
                        {formatEcuadorSaleSchedule(
                          reservation.sale.starts_at,
                          reservation.sale.ends_at,
                        )}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[76px_1fr] gap-2">
                      <dt className="font-bold uppercase tracking-wide text-ink-500">Lugar</dt>
                      <dd className="font-semibold text-ink-900">
                        {reservation.sale.location_text}
                      </dd>
                    </div>
                  </dl>

                  {statusDisplay.reasonText && (
                    <p className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <strong>Motivo:</strong> {statusDisplay.reasonText}{' '}
                      <span className="text-amber-800">(Sin strike)</span>
                    </p>
                  )}

                  {reservation.status === 'DELIVERED' && (
                    <div className="mt-3">
                      {reservation.can_review ? (
                        <Link
                          to={`/my-reservations/${reservation.id}`}
                          className="inline-flex min-h-11 items-center text-sm font-bold text-brand-700 underline underline-offset-4 hover:text-brand-900"
                        >
                          Calificar experiencia
                        </Link>
                      ) : (
                        <p className="text-xs text-ink-700">
                          {getReviewIneligibilityMessage(reservation.review_ineligibility_reason)}
                        </p>
                      )}
                    </div>
                  )}

                  {countdownMeta && (
                    <p className="mt-2.5 text-xs font-bold text-brand-700">
                      <Countdown
                        targetIso={countdownMeta.targetIso}
                        serverTimeIso={serverTimeIso}
                        prefix={countdownMeta.prefix}
                        expiredLabel={countdownMeta.expiredLabel}
                      />
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                    <div>
                      <p className="text-xs text-ink-500">Total (pago presencial)</p>
                      <p className="text-base font-extrabold text-ink-900 tabular-nums">
                        {formatUSD(reservation.total_amount_snapshot)}
                      </p>
                    </div>

                    <Link
                      to={`/my-reservations/${reservation.id}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-ink-500 bg-surface px-4 text-sm font-semibold text-ink-900 transition-colors hover:bg-canvas"
                    >
                      Ver detalle
                    </Link>
                  </div>
                </article>
              )
            })
          )}
        </section>
      )}
    </div>
  )
}
