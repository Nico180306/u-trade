import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Countdown, Modal, ProgressSteps, Skeleton } from '../../../shared/components'
import {
  CheckIcon,
  ClockIcon,
  CopyIcon,
  MapPinIcon,
  MessageCircleIcon,
  PhoneIcon,
  StarIcon,
} from '../../../shared/components/icons'
import { WalkingStudent } from '../../../shared/components/WalkingStudent'
import { SellerAvatar } from '../../seller-onboarding/components/SellerAvatar'
import { useOnlineStatus } from '../../../shared/hooks/useOnlineStatus'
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
import { describeReservedItems, RESERVATION_STEPS } from '../summary'
import {
  calculateLineSubtotal,
  formatTelHref,
  formatWhatsAppHref,
  getPaymentMethodLabel,
  getReservationSaleCountdownMeta,
  getReservationStatusDisplay,
} from '../constants'

function formatEventTime(isoUtc: string): string {
  return formatEcuadorDateTime(isoUtc, { dateStyle: undefined, timeStyle: 'short' })
}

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
  const [pendingRating, setPendingRating] = useState(0)

  if (!reservationId) {
    return (
      <Alert variant="error" title="Pedido no especificado">
        No pudimos identificar la reserva solicitada.
      </Alert>
    )
  }

  if (reservationQuery.isPending) {
    return (
      <div className="space-y-4">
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

  const isLiveSale = reservation.status === 'CONFIRMED' && reservation.sale.phase === 'ACTIVE'
  const trackingHeadline =
    reservation.status === 'DELIVERED'
      ? reservation.sale.title
      : reservation.status !== 'CONFIRMED'
        ? statusDisplay.label
        : reservation.sale.phase === 'ACTIVE'
          ? 'Ya puedes retirar tu pedido'
          : reservation.sale.phase === 'UPCOMING'
            ? 'Tu pedido está apartado'
            : 'La venta está cerrando'

  const saleStartMs = Date.parse(reservation.sale.starts_at)
  const saleEndMs = Date.parse(reservation.sale.ends_at)
  const timeline: Array<{ label: string; at: string | null; done: boolean; tone?: 'error' }> = [
    { label: 'Reserva confirmada', at: reservation.created_at, done: true },
    { label: 'Empieza la venta', at: reservation.sale.starts_at, done: nowMs >= saleStartMs },
    reservation.status === 'DELIVERED'
      ? { label: 'Pedido entregado', at: reservation.delivered_at, done: true }
      : reservation.status === 'CANCELLED_BY_BUYER' || reservation.status === 'CANCELLED_BY_SELLER'
        ? { label: statusDisplay.label, at: reservation.cancelled_at, done: true, tone: 'error' }
        : reservation.status === 'NO_SHOW'
          ? { label: 'No se retiró el pedido', at: null, done: true, tone: 'error' }
          : { label: 'Cierra la venta', at: reservation.sale.ends_at, done: nowMs >= saleEndMs },
  ]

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
        <section
          role="status"
          className="success-pop flex items-center gap-4 rounded-2xl bg-feedback-success-bg p-4"
        >
          <WalkingStudent pose="wave" className="h-20 w-auto shrink-0" />
          <div>
            <h2 className="font-display text-lg font-semibold text-ink-900">¡Reserva confirmada!</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-700">
              Reservaste{' '}
              <strong>
                {describeReservedItems(
                  reservation.items.map((line) => ({
                    name: line.item_name_snapshot,
                    quantity: line.quantity,
                  })),
                )}
              </strong>{' '}
              a <strong>{reservation.seller.venture_name}</strong> por{' '}
              <strong>{formatUSD(reservation.total_amount_snapshot)}</strong>. Muestra tu código al
              retirar en {reservation.sale.location_text} y paga directamente a quien vende.
            </p>
          </div>
        </section>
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

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isLiveSale ? (
              <Badge variant="success">
                <span aria-hidden="true" className="live-dot h-2 w-2 rounded-full bg-feedback-success" />
                Venta en curso
              </Badge>
            ) : (
              <ReservationStatusBadge
                status={reservation.status}
                cancellationReason={reservation.cancellation_reason}
                audience="buyer"
              />
            )}
            <h1 className="mt-2 font-display text-2xl font-semibold leading-tight tracking-tight text-ink-900">
              {trackingHeadline}
            </h1>
            <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-700">
              <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
              {reservation.sale.location_text}
            </p>
          </div>
          {reservation.status === 'CONFIRMED' && saleCountdownMeta && (
            <div className="shrink-0 rounded-xl border border-line px-3 py-2 text-right">
              <p className="text-[11px] font-medium text-ink-500">{saleCountdownMeta.prefix.trim()}</p>
              <p className="font-display text-lg font-semibold text-ink-900 tabular-nums">
                <Countdown
                  targetIso={saleCountdownMeta.targetIso}
                  serverTimeIso={reservation.server_time}
                  expiredLabel={saleCountdownMeta.expiredLabel}
                  onExpire={() => void reservationQuery.refetch()}
                />
              </p>
            </div>
          )}
        </div>

        {(reservation.status === 'CONFIRMED' || reservation.status === 'DELIVERED') && (
          <ProgressSteps
            steps={RESERVATION_STEPS}
            currentIndex={reservation.status === 'DELIVERED' ? RESERVATION_STEPS.length : 2}
            label="Progreso de tu reserva"
          />
        )}

        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
          <ClockIcon className="h-4 w-4 shrink-0 text-ink-500" />
          {formatEcuadorSaleSchedule(reservation.sale.starts_at, reservation.sale.ends_at)}
        </p>

        {reservation.status !== 'CONFIRMED' && reservation.status !== 'DELIVERED' && (
          <Alert
            variant={
              reservation.status === 'NO_SHOW'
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
          </Alert>
        )}
      </section>

      {reservation.status === 'DELIVERED' && (
        <section className="success-pop rounded-2xl border border-line bg-surface p-5 text-center shadow-xs">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-500 text-white">
            <CheckIcon className="h-7 w-7" />
          </span>
          <h2 className="mt-3 font-display text-xl font-semibold text-ink-900">Pedido entregado</h2>
          {reservation.delivered_at && (
            <p className="mt-0.5 text-sm text-ink-500">
              {formatEcuadorDateTime(reservation.delivered_at)}
            </p>
          )}

          {reviewSubmitted ? (
            <p className="mt-4 text-sm font-semibold text-feedback-success">Gracias, tu reseña ya está publicada.</p>
          ) : reservation.can_review ? (
            <>
              <p className="mt-4 text-sm text-ink-700">¿Cómo te fue con {reservation.seller.venture_name}?</p>
              <div className="mt-2 flex justify-center gap-1" role="group" aria-label="Calificar con estrellas">
                {[1, 2, 3, 4, 5].map((stars) => (
                  <button
                    key={stars}
                    type="button"
                    aria-label={`${stars} ${stars === 1 ? 'estrella' : 'estrellas'}`}
                    onClick={() => {
                      setPendingRating(stars)
                      setReviewModalOpen(true)
                    }}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-line transition-colors hover:text-accent-500"
                  >
                    <StarIcon className="h-8 w-8 fill-current" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-4 text-sm text-ink-700">{reviewIneligibilityMessage}</p>
          )}

          <Link
            to="/"
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-700 px-5 text-base font-semibold text-white transition-colors hover:bg-brand-900"
          >
            Volver al inicio
          </Link>
        </section>
      )}

      {reservation.status === 'NO_SHOW' && <NoShowDisputeCard strikeId={strikeId} />}

      {reservation.status === 'CONFIRMED' && (
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-ink-700">Tu código de retiro</h2>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="rounded-lg border-2 border-ink-900 bg-ink-900 px-3 py-1.5 font-mono text-2xl font-bold tracking-widest text-white tabular-nums">
              {reservation.public_code}
            </p>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-canvas"
            >
              {codeCopied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
              {codeCopied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <p className="mt-2 text-xs text-ink-500">Muéstralo o enséñale el QR a quien vende al retirar.</p>
          <ReservationQrCard
            reservationId={reservation.id}
            status={reservation.status}
            fallbackPublicCode={reservation.public_code}
          />
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Link to={`/sellers/${reservation.seller.id}`} className="flex min-w-0 flex-1 items-center gap-3">
            <SellerAvatar ventureName={reservation.seller.venture_name} logoUrl={null} size="md" />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-ink-900">{reservation.seller.venture_name}</span>
              <span className="block truncate text-xs text-ink-500">{reservation.sale.title}</span>
            </span>
          </Link>
          {visibleContactPhone && (
            <div className="flex shrink-0 gap-2">
              <a
                href={formatWhatsAppHref(visibleContactPhone)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Escribir por WhatsApp a ${reservation.seller.venture_name}`}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-700 transition-colors hover:bg-brand-100"
              >
                <MessageCircleIcon className="h-5 w-5" />
              </a>
              <a
                href={formatTelHref(visibleContactPhone)}
                aria-label={`Llamar a ${reservation.seller.venture_name}`}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-700 text-white transition-colors hover:bg-brand-900"
              >
                <PhoneIcon className="h-5 w-5" />
              </a>
            </div>
          )}
        </div>
        {visibleContactPhone && (
          <p className="mt-3 border-t border-line pt-3 text-xs text-ink-500">
            Por privacidad (LOPDP), el contacto solo se muestra mientras tu reserva está activa.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-semibold text-ink-900">Historial</h2>
        <ol className="mt-3">
          {timeline.map((event, index) => (
            <li key={event.label} className="relative flex gap-3 pb-4 last:pb-0">
              {index < timeline.length - 1 && (
                <span
                  aria-hidden="true"
                  className={[
                    'absolute left-[7px] top-4 h-full w-0.5',
                    event.done ? 'bg-brand-500' : 'bg-line',
                  ].join(' ')}
                />
              )}
              <span
                aria-hidden="true"
                className={[
                  'relative z-10 mt-0.5 h-4 w-4 shrink-0 rounded-full border-2',
                  event.done ? 'border-brand-500 bg-brand-500' : 'border-line bg-surface',
                  event.tone === 'error' ? 'border-feedback-error bg-feedback-error' : '',
                ].join(' ')}
              />
              <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                <p className={['text-sm', event.done ? 'font-semibold text-ink-900' : 'text-ink-500'].join(' ')}>
                  {event.label}
                </p>
                {event.at && (
                  <p className="shrink-0 text-xs text-ink-500 tabular-nums">{formatEventTime(event.at)}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-semibold text-ink-900">Lo que reservaste</h2>
        <ul className="mt-3 divide-y divide-line">
          {reservation.items.map((line) => (
            <li key={line.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
              <p className="min-w-0 text-sm text-ink-900">
                <span className="font-semibold text-brand-700 tabular-nums">{line.quantity}×</span>{' '}
                {line.item_name_snapshot}
              </p>
              <p className="shrink-0 text-sm font-semibold text-ink-900 tabular-nums">
                {formatUSD(calculateLineSubtotal(line.unit_price_snapshot, line.quantity))}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-end justify-between gap-3 border-t border-line pt-3">
          <div>
            <p className="text-xs text-ink-500">Pagas al retirar con</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {reservation.sale.accepted_payment_methods.map((method) => (
                <Badge key={method} variant="neutral">
                  {getPaymentMethodLabel(method)}
                </Badge>
              ))}
            </div>
          </div>
          <p className="font-display text-xl font-semibold text-brand-700 tabular-nums">
            {formatUSD(reservation.total_amount_snapshot)}
          </p>
        </div>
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
          {isCancelWindowOpen && (
            <p className="mt-1 text-sm font-semibold text-ink-900">
              <Countdown
                targetIso={reservation.cancel_deadline_at}
                serverTimeIso={reservation.server_time}
                prefix="Te quedan "
                expiredLabel="Plazo cerrado"
                onExpire={() => void reservationQuery.refetch()}
              />
            </p>
          )}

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
        key={`${reservation.id}-${pendingRating}`}
        initialRating={pendingRating}
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        reservationId={reservation.id}
        sellerName={reservation.seller.venture_name}
        onSuccess={() => setReviewSubmittedForId(reservation.id)}
      />
    </div>
  )
}
