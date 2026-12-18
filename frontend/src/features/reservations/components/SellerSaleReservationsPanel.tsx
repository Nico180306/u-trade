import { useMemo, useState, type FormEvent } from 'react'
import { Alert, Button, Countdown, EmptyState, Modal, Skeleton, Textarea } from '../../../shared/components'
import { ChevronDownIcon, LockIcon, QrCodeIcon } from '../../../shared/components/icons'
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
    let list: SellerReservation[]
    switch (filter) {
      case 'CONFIRMED':
        list = allReservations.filter((item) => item.status === 'CONFIRMED')
        break
      case 'DELIVERED':
        list = allReservations.filter((item) => item.status === 'DELIVERED')
        break
      case 'CANCELLED':
        list = allReservations.filter(
          (item) =>
            item.status === 'CANCELLED_BY_BUYER' || item.status === 'CANCELLED_BY_SELLER',
        )
        break
      case 'NO_SHOW':
        list = allReservations.filter((item) => item.status === 'NO_SHOW')
        break
      default: {
        // Pendientes de entrega (CONFIRMED) siempre primero, conservando el orden de llegada.
        const pending = allReservations.filter((item) => item.status === 'CONFIRMED')
        const rest = allReservations.filter((item) => item.status !== 'CONFIRMED')
        list = [...pending, ...rest]
      }
    }
    return list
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
      <section aria-label="Reservas de esta venta" className="flex items-center gap-3 rounded-2xl bg-line/40 px-4 py-3">
        <LockIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-500" />
        <p className="text-[13px] text-ink-700">Las reservas aparecerán aquí al publicar.</p>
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
    <section className="space-y-4 rounded-3xl bg-surface p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink-900">
            Reservas
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700 tabular-nums">
              {counts.all}
            </span>
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {counts.confirmed > 0
              ? `${counts.confirmed} ${counts.confirmed === 1 ? 'pendiente' : 'pendientes'} de entrega · te pagan al retirar.`
              : 'Por orden de llegada. Te pagan en persona al entregar.'}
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

      {/* Acción principal arriba para validar entregas sin hacer scroll */}
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          disabled={!canValidatePickup}
          onClick={() => setScannerOpen(true)}
          className="gap-2 rounded-2xl"
        >
          <QrCodeIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
          Validar entrega (QR / código)
        </Button>
        {!canValidatePickup && (
          <p className="text-xs text-ink-500">{pickupDisabledReason}</p>
        )}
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
                'inline-flex min-h-11 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors',
                isActive
                  ? 'bg-brand-solid text-white'
                  : 'bg-canvas text-ink-700 ring-1 ring-line-strong hover:bg-brand-50 hover:text-ink-900',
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
        <EmptyState
          size="sm"
          title={
            counts.all === 0
              ? 'Todavía no hay reservas en esta venta'
              : 'No hay reservas con este filtro'
          }
          description={
            counts.all === 0
              ? 'Cuando alguien aparte productos, aparecerá aquí con su código público.'
              : 'Prueba seleccionando otro estado para ver el resto de pedidos.'
          }
        />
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
                className="space-y-3 rounded-2xl bg-canvas p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-lg bg-scrim px-2.5 py-1 font-mono text-xs font-extrabold tracking-wider text-white tabular-nums dark:bg-[#22322c] dark:text-ink-900 dark:ring-1 dark:ring-line">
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
                <ul className="space-y-1 rounded-xl bg-surface p-3 text-xs">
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
                  <li className="flex items-center justify-between pt-1.5 text-xs font-bold text-ink-900">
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
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/55 dark:text-amber-100">
                    <strong>Motivo de liberación:</strong> {statusDisplay.reasonText}{' '}
                    <span>(0 strikes)</span>
                  </p>
                )}

                {isConfirmed && isActiveSale ? (
                  <div className="space-y-2">
                    {!reservation.can_release && (
                      <p className="text-center text-[13px] font-medium text-ink-700">
                        <Countdown
                          targetIso={reservation.release_available_at}
                          serverTimeIso={serverTimeIso}
                          prefix="Liberación disponible en "
                          expiredLabel="Actualizando disponibilidad…"
                          onExpire={() => void reservationsQuery.refetch()}
                        />
                      </p>
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      fullWidth
                      disabled={!reservation.can_release}
                      onClick={() => openReleaseModal(reservation)}
                    >
                      Liberar reserva
                    </Button>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      )}

      <details className="group rounded-2xl bg-canvas">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 text-sm font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
          ¿Cómo funciona liberar una reserva?
          <ChevronDownIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-500 transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <p className="px-4 pb-3 text-[13px] text-ink-700">
          Con la venta en curso y tras 30 minutos de la reserva, puedes liberarla: las unidades vuelven al stock y el comprador no recibe strike.
        </p>
      </details>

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
