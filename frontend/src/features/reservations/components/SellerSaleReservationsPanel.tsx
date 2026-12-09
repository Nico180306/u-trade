import { useMemo, useState, type FormEvent } from 'react'
import { Alert, Button, Countdown, Modal, Skeleton, Textarea } from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime, formatUSD } from '../../../shared/utils/format'
import { PickupQrScannerModal } from '../../qr-validation'
import type { Sale } from '../../seller-sales/api'
import {
  useReleaseSellerReservation,
  useSellerSaleReservations,
  type SellerReservation,
} from '../api'
import {
  getReservationStatusDisplay,
  RELEASE_REASON_MAX_LENGTH,
} from '../constants'
import { ReservationStatusBadge } from './ReservationStatusBadge'

type SellerReservationFilter = 'ALL' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED' | 'NO_SHOW'

export interface SellerSaleReservationsPanelProps {
  sale: Pick<Sale, 'id' | 'status' | 'phase'>
}

export function SellerSaleReservationsPanel({ sale }: SellerSaleReservationsPanelProps) {
  const isDraft = sale.status === 'DRAFT'
  const reservationsQuery = useSellerSaleReservations(sale.id, !isDraft)
  const releaseMutation = useReleaseSellerReservation(sale.id)

  const [filter, setFilter] = useState<SellerReservationFilter>('ALL')
  const [releaseTarget, setReleaseTarget] = useState<SellerReservation | null>(null)
  const [releaseReason, setReleaseReason] = useState('')
  const [reasonClientError, setReasonClientError] = useState<string | null>(null)
  const [releasedNotice, setReleasedNotice] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)

  const canValidatePickup =
    sale.status === 'PUBLISHED' && (sale.phase === 'ACTIVE' || sale.phase === 'RECONCILING')
  const pickupDisabledReason =
    sale.phase === 'UPCOMING'
      ? 'Disponible cuando la venta inicie (en curso o durante las 2 horas de conciliación).'
      : 'Solo se pueden validar entregas mientras la venta está en curso o en sus 2 horas de conciliación.'

  const allReservations = useMemo(
    () => reservationsQuery.data?.results ?? [],
    [reservationsQuery.data?.results],
  )
  const serverTimeIso = reservationsQuery.data?.server_time ?? null

  const counts = useMemo(() => {
    let confirmed = 0
    let delivered = 0
    let cancelled = 0
    let noShow = 0

    for (const item of allReservations) {
      if (item.status === 'CONFIRMED') {
        confirmed += 1
      } else if (item.status === 'DELIVERED') {
        delivered += 1
      } else if (item.status === 'CANCELLED_BY_BUYER' || item.status === 'CANCELLED_BY_SELLER') {
        cancelled += 1
      } else if (item.status === 'NO_SHOW') {
        noShow += 1
      }
    }

    return {
      all: allReservations.length,
      confirmed,
      delivered,
      cancelled,
      noShow,
    }
  }, [allReservations])

  const filteredReservations = useMemo(() => {
    switch (filter) {
      case 'CONFIRMED':
        return allReservations.filter((item) => item.status === 'CONFIRMED')
      case 'DELIVERED':
        return allReservations.filter((item) => item.status === 'DELIVERED')
      case 'CANCELLED':
        return allReservations.filter(
          (item) =>
            item.status === 'CANCELLED_BY_BUYER' || item.status === 'CANCELLED_BY_SELLER',
        )
      case 'NO_SHOW':
        return allReservations.filter((item) => item.status === 'NO_SHOW')
      default:
        return allReservations
    }
  }, [allReservations, filter])

  const releaseFieldErrors = getFieldErrors(releaseMutation.error)

  function openReleaseModal(reservation: SellerReservation) {
    releaseMutation.reset()
    setReasonClientError(null)
    setReleaseReason('')
    setReleaseTarget(reservation)
  }

  function closeReleaseModal() {
    if (releaseMutation.isPending) {
      return
    }
    setReleaseTarget(null)
    setReleaseReason('')
    setReasonClientError(null)
    releaseMutation.reset()
  }

  function handleReleaseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!releaseTarget) {
      return
    }

    const trimmedReason = releaseReason.trim()
    if (!trimmedReason) {
      setReasonClientError('Indica el motivo por el cual liberas esta reserva.')
      return
    }
    if (trimmedReason.length > RELEASE_REASON_MAX_LENGTH) {
      setReasonClientError(
        `El motivo no puede superar los ${RELEASE_REASON_MAX_LENGTH} caracteres.`,
      )
      return
    }

    setReasonClientError(null)
    setReleasedNotice(null)

    releaseMutation.mutate(
      {
        reservationId: releaseTarget.id,
        payload: { reason: trimmedReason },
      },
      {
        onSuccess: (updated) => {
          setReleaseTarget(null)
          setReleaseReason('')
          setReleasedNotice(
            `Reserva ${updated.public_code} liberada. El stock regresó al inventario y no se aplicó strike al comprador.`,
          )
        },
      },
    )
  }

  if (isDraft) {
    return (
      <section className="rounded-2xl border border-dashed border-line bg-canvas p-5">
        <h2 className="text-base font-bold text-ink-900">Reservas de esta venta</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-700">
          Cuando publiques esta venta, aquí verás las reservas de tus compradores, sus códigos
          públicos y la opción <strong>Liberar reserva</strong> (disponible en venta en curso tras
          30 minutos, sin strike).
        </p>
      </section>
    )
  }

  const filterOptions: Array<{ key: SellerReservationFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'Todas', count: counts.all },
    { key: 'CONFIRMED', label: 'Confirmadas', count: counts.confirmed },
    { key: 'DELIVERED', label: 'Entregadas', count: counts.delivered },
    { key: 'CANCELLED', label: 'Canceladas/Liberadas', count: counts.cancelled },
  ]
  if (counts.noShow > 0) {
    filterOptions.push({ key: 'NO_SHOW', label: 'No retiradas', count: counts.noShow })
  }

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-ink-900">
            Reservas de la venta ({counts.all})
          </h2>
          <p className="mt-0.5 text-xs text-ink-500">
            Ordenadas por llegada. El pago se coordina y recibe en persona al entregar.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="md"
          loading={reservationsQuery.isFetching && !reservationsQuery.isPending}
          onClick={() => void reservationsQuery.refetch()}
        >
          Actualizar
        </Button>
      </div>

      {sale.phase === 'RECONCILING' && (
        <Alert variant="warning" title="Ventana de conciliación (2 horas)">
          Durante la conciliación no se pueden liberar reservas. Usa este tiempo solo para registrar
          entregas pendientes; las ausencias (No-Show) se procesan automáticamente al cierre.
        </Alert>
      )}

      {releasedNotice && <Alert variant="success">{releasedNotice}</Alert>}

      {/* Filtros rápidos por estado */}
      <div
        role="group"
        aria-label="Filtrar reservas por estado"
        className="flex flex-wrap gap-1.5"
      >
        {filterOptions.map((option) => {
          const isActive = filter === option.key
          return (
            <button
              key={option.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilter(option.key)}
              className={[
                'inline-flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-xs font-semibold transition-colors',
                isActive
                  ? 'bg-brand-700 text-white'
                  : 'border border-ink-500 bg-canvas text-ink-700 hover:bg-slate-100 hover:text-ink-900',
              ].join(' ')}
            >
              {option.label} ({option.count})
            </button>
          )
        })}
      </div>

      {reservationsQuery.isPending ? (
        <div className="space-y-3" role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Cargando reservas de la venta…</span>
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      ) : reservationsQuery.isError ? (
        <Alert variant="error" title="No pudimos cargar las reservas">
          <p>{getErrorMessage(reservationsQuery.error)}</p>
        </Alert>
      ) : filteredReservations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-canvas p-5 text-center">
          <p className="text-sm font-semibold text-ink-900">
            {counts.all === 0
              ? 'Todavía no hay reservas en esta venta'
              : 'No hay reservas con este filtro'}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            {counts.all === 0
              ? 'Cuando alguien aparte productos, aparecerá aquí con su código público.'
              : 'Prueba seleccionando otro estado para ver el resto de pedidos.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReservations.map((reservation) => {
            const statusDisplay = getReservationStatusDisplay(
              reservation.status,
              reservation.cancellation_reason,
              'seller',
            )
            const isConfirmed = reservation.status === 'CONFIRMED'
            const isActiveSale = sale.status === 'PUBLISHED' && sale.phase === 'ACTIVE'
            const buyerName = reservation.buyer.full_name.trim() || 'Comprador'

            return (
              <article
                key={reservation.id}
                className="space-y-3 rounded-xl border border-line bg-canvas p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-extrabold tracking-wider text-white tabular-nums">
                      {reservation.public_code}
                    </span>
                    <span className="text-sm font-bold text-ink-900">{buyerName}</span>
                  </div>

                  <ReservationStatusBadge
                    status={reservation.status}
                    cancellationReason={reservation.cancellation_reason}
                    audience="seller"
                  />
                </div>

                {/* Líneas reservadas */}
                <ul className="space-y-1 rounded-lg bg-surface p-3 text-xs">
                  {reservation.items.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-2 text-ink-900"
                    >
                      <span className="min-w-0 font-medium">
                        {line.quantity}× {line.item_name_snapshot}
                      </span>
                      <span className="shrink-0 font-semibold text-ink-700 tabular-nums">
                        {formatUSD(line.unit_price_snapshot)} c/u
                      </span>
                    </li>
                  ))}
                  <li className="flex items-center justify-between border-t border-line pt-1.5 text-xs font-bold text-ink-900">
                    <span>Total a cobrar en persona</span>
                    <span className="text-sm text-brand-700 tabular-nums">
                      {formatUSD(reservation.total_amount_snapshot)}
                    </span>
                  </li>
                </ul>

                <p className="text-xs text-ink-500">
                  Reservada el {formatEcuadorDateTime(reservation.created_at)} (hora Ecuador)
                  {reservation.delivered_at &&
                    ` · Entregada el ${formatEcuadorDateTime(reservation.delivered_at)}`}
                  {reservation.cancelled_at &&
                    ` · Cerrada el ${formatEcuadorDateTime(reservation.cancelled_at)}`}
                </p>

                {statusDisplay.reasonText && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <strong>Motivo de liberación:</strong> {statusDisplay.reasonText}{' '}
                    <span>(0 strikes)</span>
                  </p>
                )}

                {isConfirmed && (
                  <div className="space-y-2 border-t border-line pt-3">
                    <div className="space-y-1.5">
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        fullWidth
                        disabled={!canValidatePickup}
                        onClick={() => setScannerOpen(true)}
                      >
                        Validar entrega (QR / código)
                      </Button>
                      {!canValidatePickup && (
                        <p className="text-xs text-ink-500">{pickupDisabledReason}</p>
                      )}
                    </div>

                    {isActiveSale ? (
                      <div className="space-y-2">
                        {!reservation.can_release && (
                          <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-700">
                            <p className="font-semibold text-ink-900">
                              <Countdown
                                targetIso={reservation.release_available_at}
                                serverTimeIso={serverTimeIso}
                                prefix="Liberación disponible en "
                                expiredLabel="Actualizando disponibilidad…"
                                onExpire={() => void reservationsQuery.refetch()}
                              />
                            </p>
                            <p className="mt-0.5 text-ink-500">
                              Candado de 30 min activo. Al habilitarse podrás liberar el stock sin
                              generar strike al comprador.
                            </p>
                          </div>
                        )}

                        <Button
                          type="button"
                          variant="secondary"
                          size="md"
                          fullWidth
                          disabled={!reservation.can_release}
                          onClick={() => openReleaseModal(reservation)}
                        >
                          Liberar reserva
                        </Button>
                      </div>
                    ) : sale.phase === 'UPCOMING' ? (
                      <p className="text-xs text-ink-500">
                        La acción <strong>Liberar reserva</strong> se habilita únicamente cuando la
                        venta esté en curso y hayan pasado 30 minutos.
                      </p>
                    ) : null}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Modal motivo obligatorio para liberar reserva */}
      <Modal
        open={Boolean(releaseTarget)}
        onClose={closeReleaseModal}
        title="Liberar reserva"
        description={
          releaseTarget
            ? `Reserva ${releaseTarget.public_code} · ${releaseTarget.buyer.full_name.trim() || 'Comprador'}`
            : undefined
        }
      >
        {releaseTarget && (
          <form onSubmit={handleReleaseSubmit} className="space-y-4" noValidate>
            <Alert variant="info">
              Esta acción devuelve las unidades al stock disponible y{' '}
              <strong>no genera strike</strong> al comprador.
            </Alert>

            <div className="rounded-xl border border-line bg-canvas p-3 text-xs">
              <p className="font-bold text-ink-900">Unidades que volverán al inventario:</p>
              <ul className="mt-1 space-y-0.5 text-ink-700">
                {releaseTarget.items.map((line) => (
                  <li key={line.id}>
                    {line.quantity}× {line.item_name_snapshot}
                  </li>
                ))}
              </ul>
            </div>

            {releaseMutation.isError && (
              <Alert variant="error">{getErrorMessage(releaseMutation.error)}</Alert>
            )}

            <div className="space-y-1">
              <Textarea
                label="Motivo de liberación"
                name="reason"
                required
                rows={3}
                maxLength={RELEASE_REASON_MAX_LENGTH}
                placeholder="Ej. El comprador avisó que no podrá acercarse a retirar su pedido."
                value={releaseReason}
                onChange={(event) => {
                  setReleaseReason(event.target.value)
                  if (reasonClientError) {
                    setReasonClientError(null)
                  }
                }}
                error={reasonClientError ?? releaseFieldErrors.reason}
                hint="Este motivo se mostrará al comprador en el detalle de su pedido."
              />
              <p className="text-right text-xs text-ink-500 tabular-nums">
                {releaseReason.length}/{RELEASE_REASON_MAX_LENGTH}
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                autoFocus
                disabled={releaseMutation.isPending}
                onClick={closeReleaseModal}
              >
                Volver
              </Button>
              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={releaseMutation.isPending}
              >
                Confirmar liberación
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <PickupQrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        saleId={sale.id}
      />
    </section>
  )
}
