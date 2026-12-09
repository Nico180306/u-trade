import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Countdown, Modal, Skeleton } from '../../../shared/components'
import { useOnlineStatus } from '../../../shared/hooks/useOnlineStatus'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useMyPenalties } from '../../penalties/api'
import { NoShowDisputeCard } from '../../penalties/components'
import { ReservationQrCard } from '../../qr-validation'
import { ReviewFormModal } from '../../reviews/components/ReviewFormModal'
import { getReviewIneligibilityMessage } from '../../reviews/utils'
import {
  formatEcuadorDateTime,
  formatEcuadorSaleSchedule,
  formatUSD,
} from '../../../shared/utils/format'
import { useCancelMyReservation, useMyReservation } from '../api'
import { ReservationStatusBadge } from '../components/ReservationStatusBadge'
import {
  calculateLineSubtotal,
  formatTelHref,
  formatWhatsAppHref,
  getPaymentMethodLabel,
  getReservationSaleCountdownMeta,
  getReservationStatusDisplay,
} from '../constants'

interface ReservationDetailLocationState {
  justCreated?: boolean
}

export function ReservationDetailPage() {
  const { id: reservationId } = useParams<{ id: string }>()
  const location = useLocation()
  const locationState = (location.state as ReservationDetailLocationState | null) ?? null
  const justCreated = Boolean(locationState?.justCreated)

  const isOnline = useOnlineStatus()
  const reservationQuery = useMyReservation(reservationId)
  const isOfflineView = !isOnline || Boolean(reservationQuery.data?.offlineCached)
  const penaltiesQuery = useMyPenalties(
    reservationQuery.data?.status === 'NO_SHOW' && isOnline,
  )
  const cancelMutation = useCancelMyReservation()
  const { nowMs } = useServerClock(reservationQuery.data?.server_time ?? null)

  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [reviewSubmittedForId, setReviewSubmittedForId] = useState<string | null>(null)
  const [cancelledSuccess, setCancelledSuccess] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)

  usePageTitle(
    reservationQuery.data
      ? `Reserva ${reservationQuery.data.public_code}`
      : 'Detalle de reserva',
  )

  if (!reservationId) {
    return (
      <Alert variant="error" title="Pedido no especificado">
        No pudimos identificar la reserva solicitada.
      </Alert>
    )
  }

  if (reservationQuery.isPending) {
    return (
      <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Cargando detalle de tu reserva…</span>
        <Skeleton className="h-10 w-40 rounded-xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    )
  }

  if (reservationQuery.isError) {
    return (
      <div className="space-y-4">
        <Link
          to="/my-reservations"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:text-brand-900"
        >
          ← Volver a mis pedidos
        </Link>
        <Alert variant="error" title="No pudimos cargar tu reserva">
          <p>{getErrorMessage(reservationQuery.error)}</p>
          <div className="mt-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => void reservationQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        </Alert>
      </div>
    )
  }

  const reservation = reservationQuery.data
  const reviewSubmitted = reviewSubmittedForId === reservation.id
  const strikeId =
    reservation.status === 'NO_SHOW'
      ? penaltiesQuery.data?.strikes.find(
          (strike) => strike.reservation.id === reservation.id,
        )?.id ?? null
      : null
  const statusDisplay = getReservationStatusDisplay(
    reservation.status,
    reservation.cancellation_reason,
    'buyer',
  )
  const saleCountdownMeta =
    reservation.status === 'CONFIRMED' ? getReservationSaleCountdownMeta(reservation.sale) : null

  const cancelDeadlineMs = Date.parse(reservation.cancel_deadline_at)
  const isCancelWindowOpen =
    reservation.status === 'CONFIRMED' &&
    reservation.can_cancel &&
    Number.isFinite(cancelDeadlineMs) &&
    nowMs < cancelDeadlineMs

  // Privacidad LOPDP: mostrar contact_phone ÚNICAMENTE cuando status === 'CONFIRMED' y no es null.
  const visibleContactPhone =
    reservation.status === 'CONFIRMED' && reservation.seller.contact_phone
      ? reservation.seller.contact_phone
      : null

  const reviewIneligibilityMessage = reservation.review_ineligibility_reason
    ? getReviewIneligibilityMessage(reservation.review_ineligibility_reason)
    : null

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(reservation.public_code)
      setCodeCopied(true)
      window.setTimeout(() => setCodeCopied(false), 2000)
    } catch {
      setCodeCopied(false)
    }
  }

  function handleConfirmCancel() {
    cancelMutation.mutate(reservation.id, {
      onSuccess: () => {
        setCancelModalOpen(false)
        setCancelledSuccess(true)
      },
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/my-reservations"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:text-brand-900"
        >
          ← Volver a mis pedidos
        </Link>
      </div>

      {reservation.offlineCached && (
        <Alert variant="warning" title="Modo sin conexión · Copia local">
          Estás viendo una copia guardada en tu dispositivo. Puedes mostrar tu código QR y el
          código manual al vendedor; los cambios de estado se sincronizarán al recuperar internet.
        </Alert>
      )}

      {justCreated && reservation.status === 'CONFIRMED' && (
        <Alert variant="success" title="¡Reserva confirmada!">
          Tu stock quedó apartado. Presenta tu código público al retirar y realiza el pago
          directamente al vendedor.
        </Alert>
      )}

      {cancelledSuccess && (
        <Alert variant="info" title="Reserva cancelada">
          Tu pedido fue cancelado sin strike y las unidades regresaron al inventario de la venta.
        </Alert>
      )}

      {reviewSubmitted && (
        <Alert variant="success" title="Gracias por tu reseña">
          Tu experiencia ya fue publicada en el perfil del emprendimiento.
        </Alert>
      )}

      {/* Código público destacado + estado */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-extrabold tracking-tight text-ink-900">Detalle de reserva</h1>
          <ReservationStatusBadge
            status={reservation.status}
            cancellationReason={reservation.cancellation_reason}
            audience="buyer"
          />
        </div>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-900 p-4 text-center text-white">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-300">
            Código público de retiro
          </p>
          <p className="mt-1.5 font-mono text-3xl font-extrabold tracking-widest tabular-nums">
            {reservation.public_code}
          </p>
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-400 bg-slate-800 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {codeCopied ? '¡Código copiado!' : 'Copiar código'}
            </button>
          </div>
          <span role="status" aria-live="polite" className="sr-only">
            {codeCopied ? `Código ${reservation.public_code} copiado al portapapeles.` : ''}
          </span>
        </div>

        <ReservationQrCard
          reservationId={reservation.id}
          status={reservation.status}
          fallbackPublicCode={reservation.public_code}
        />

        {/* Explicación contextual del estado */}
        <div className="mt-4 space-y-2">
          <Alert
            variant={
              reservation.status === 'DELIVERED'
                ? 'success'
                : reservation.status === 'NO_SHOW'
                  ? 'error'
                  : reservation.status === 'CANCELLED_BY_SELLER'
                    ? 'warning'
                    : 'info'
            }
          >
            <p>{statusDisplay.description}</p>
            {statusDisplay.reasonText && (
              <p className="mt-1.5 font-semibold">
                Motivo indicado por el vendedor: {statusDisplay.reasonText}
              </p>
            )}
            {reservation.delivered_at && (
              <p className="mt-1 text-xs">
                Entregada el {formatEcuadorDateTime(reservation.delivered_at)} (hora Ecuador).
              </p>
            )}
            {reservation.cancelled_at && (
              <p className="mt-1 text-xs">
                Cancelada el {formatEcuadorDateTime(reservation.cancelled_at)} (hora Ecuador).
              </p>
            )}
          </Alert>
        </div>

        {/* Cuentas regresivas sincronizadas con server_time */}
        {reservation.status === 'CONFIRMED' && (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {saleCountdownMeta && (
              <div className="rounded-xl border border-line bg-canvas p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
                  Estado de la venta
                </p>
                <p className="mt-1 text-sm font-bold text-brand-700">
                  <Countdown
                    targetIso={saleCountdownMeta.targetIso}
                    serverTimeIso={reservation.server_time}
                    prefix={saleCountdownMeta.prefix}
                    expiredLabel={saleCountdownMeta.expiredLabel}
                    onExpire={() => void reservationQuery.refetch()}
                  />
                </p>
              </div>
            )}

            <div className="rounded-xl border border-line bg-canvas p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
                Cancelación libre (0 strikes)
              </p>
              <p className="mt-1 text-sm font-bold text-ink-900">
                <Countdown
                  targetIso={reservation.cancel_deadline_at}
                  serverTimeIso={reservation.server_time}
                  prefix="Disponible por "
                  expiredLabel="Plazo cerrado"
                  onExpire={() => void reservationQuery.refetch()}
                />
              </p>
            </div>
          </div>
        )}
      </section>

      {reservation.status === 'NO_SHOW' && (
        <NoShowDisputeCard strikeId={strikeId} />
      )}

      {reservation.status === 'DELIVERED' && (
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <h2 className="text-base font-bold text-ink-900">Reseña del emprendimiento</h2>
          {reservation.can_review ? (
            <>
              <p className="mt-1 text-sm text-ink-700">
                Cuéntale a otras personas cómo fue tu experiencia con {reservation.seller.venture_name}.
              </p>
              <Button
                type="button"
                className="mt-4"
                disabled={reviewSubmitted}
                onClick={() => setReviewModalOpen(true)}
              >
                {reviewSubmitted ? 'Reseña enviada' : 'Calificar experiencia'}
              </Button>
            </>
          ) : (
            <p className="mt-1 text-sm text-ink-700">{reviewIneligibilityMessage}</p>
          )}
        </section>
      )}

      {/* Resumen de líneas del pedido */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-bold text-ink-900">Productos reservados</h2>

        <ul className="mt-3 divide-y divide-line">
          {reservation.items.map((line) => (
            <li
              key={line.id}
              className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink-900">{line.item_name_snapshot}</p>
                <p className="mt-0.5 text-xs text-ink-500 tabular-nums">
                  {line.quantity} {line.quantity === 1 ? 'unidad' : 'unidades'} ×{' '}
                  {formatUSD(line.unit_price_snapshot)}
                </p>
              </div>
              <p className="shrink-0 text-sm font-extrabold text-ink-900 tabular-nums">
                {formatUSD(calculateLineSubtotal(line.unit_price_snapshot, line.quantity))}
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
          <div>
            <p className="text-sm font-bold text-ink-900">Total acordado</p>
            <p className="text-xs text-ink-500">Se paga presencialmente al retirar</p>
          </div>
          <p className="text-xl font-extrabold text-brand-700 tabular-nums">
            {formatUSD(reservation.total_amount_snapshot)}
          </p>
        </div>
      </section>

      {/* Venta, ubicación, métodos de pago y contacto LOPDP */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink-900">{reservation.sale.title}</h2>
            <Link
              to={`/sellers/${reservation.seller.id}`}
              className="mt-0.5 inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-900"
            >
              {reservation.seller.venture_name}
            </Link>
          </div>
        </div>

        <dl className="space-y-2.5 rounded-xl bg-canvas p-3.5 text-sm">
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-ink-500">
              Horario de retiro (Ecuador)
            </dt>
            <dd className="mt-0.5 font-semibold text-ink-900">
              {formatEcuadorSaleSchedule(reservation.sale.starts_at, reservation.sale.ends_at)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-ink-500">
              Ubicación presencial
            </dt>
            <dd className="mt-0.5 font-semibold text-ink-900">{reservation.sale.location_text}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-ink-500">
              Métodos de pago aceptados
            </dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {reservation.sale.accepted_payment_methods.map((method) => (
                <Badge key={method} variant="neutral">
                  {getPaymentMethodLabel(method)}
                </Badge>
              ))}
            </dd>
          </div>
        </dl>

        <p className="rounded-xl border border-brand-100 bg-brand-50 px-3.5 py-2.5 text-xs leading-relaxed text-brand-900">
          <strong>Pago 100% fuera de U-Trade:</strong> realiza el pago directamente al vendedor al
          recibir tu pedido.
        </p>

        {/* Privacidad LOPDP: teléfono del vendedor solo si status === CONFIRMED y no es null */}
        {visibleContactPhone && (
          <div className="rounded-xl border border-line bg-canvas p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
                  Contacto del vendedor
                </p>
                <p className="mt-0.5 text-sm font-bold text-ink-900 tabular-nums">
                  {visibleContactPhone}
                </p>
              </div>
              <Badge variant="info">Solo en reserva activa</Badge>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <a
                href={formatTelHref(visibleContactPhone)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-ink-500 bg-surface px-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-slate-100"
              >
                Llamar
              </a>
              <a
                href={formatWhatsAppHref(visibleContactPhone)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-700 px-3 text-sm font-semibold text-white transition-colors hover:bg-brand-900"
              >
                WhatsApp
              </a>
            </div>
            <p className="mt-2 text-xs text-ink-500">
              Por privacidad (LOPDP), este teléfono se oculta automáticamente al finalizar o
              cancelar el pedido.
            </p>
          </div>
        )}

        <p className="text-xs text-ink-500">
          Reserva registrada el {formatEcuadorDateTime(reservation.created_at)} (hora Ecuador).
        </p>
      </section>

      {/* Acción de cancelación del comprador */}
      {reservation.status === 'CONFIRMED' && (
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <h2 className="text-base font-bold text-ink-900">¿Necesitas cancelar tu pedido?</h2>
          <p className="mt-1 text-sm text-ink-700">
            {isCancelWindowOpen
              ? 'Puedes cancelar libremente hasta 30 minutos antes del fin de la venta sin recibir strikes.'
              : 'El plazo de cancelación libre cerró 30 minutos antes del fin de la venta.'}
          </p>

          <div className="mt-4">
            <Button
              type="button"
              variant="danger"
              size="lg"
              fullWidth
              disabled={!isCancelWindowOpen || isOfflineView || cancelMutation.isPending}
              onClick={() => {
                cancelMutation.reset()
                setCancelModalOpen(true)
              }}
            >
              {isOfflineView ? 'Conéctate a internet para cancelar' : 'Cancelar reserva'}
            </Button>
          </div>
        </section>
      )}

      {/* Modal confirmar cancelación (aclara 0 strikes) */}
      <Modal
        open={cancelModalOpen}
        onClose={() => {
          if (!cancelMutation.isPending) {
            setCancelModalOpen(false)
          }
        }}
        title="¿Cancelar esta reserva?"
        description="Esta acción liberará tus unidades de inmediato para otros compradores."
      >
        <div className="space-y-4">
          <Alert variant="info">
            Cancelar dentro del plazo genera <strong>0 strikes</strong> en tu cuenta.
          </Alert>

          <div className="rounded-xl border border-line bg-canvas p-3 text-xs">
            <p className="font-bold text-ink-900">
              Código {reservation.public_code} · {formatUSD(reservation.total_amount_snapshot)}
            </p>
            <p className="mt-0.5 text-ink-700">{reservation.sale.title}</p>
          </div>

          {cancelMutation.isError && (
            <Alert variant="error">{getErrorMessage(cancelMutation.error)}</Alert>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              autoFocus
              disabled={cancelMutation.isPending}
              onClick={() => setCancelModalOpen(false)}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="danger"
              size="lg"
              fullWidth
              loading={cancelMutation.isPending}
              onClick={handleConfirmCancel}
            >
              Sí, cancelar reserva
            </Button>
          </div>
        </div>
      </Modal>

      <ReviewFormModal
        key={reservation.id}
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        reservationId={reservation.id}
        sellerName={reservation.seller.venture_name}
        onSuccess={() => setReviewSubmittedForId(reservation.id)}
      />
    </div>
  )
}
