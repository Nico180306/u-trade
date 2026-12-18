import { useEffect, useLayoutEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Countdown, Modal, ProgressSteps, Skeleton } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import {
  CheckIcon,
  ClockIcon,
  MapPinIcon,
  MessageCircleIcon,
  PhoneIcon,
  StarIcon,
  WalletIcon,
  AlertTriangleIcon,
  ChevronRightIcon,
  InfoIcon,
  ShieldCheckIcon,
} from '../../../shared/components/icons'
import { NoticeBanner } from '../../../shared/components/NoticeBanner'
import { StatusNotice, type StatusNoticeTone } from '../../../shared/components/StatusNotice'
import { useCurrentUser } from '../../auth/hooks'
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
  formatEcuadorFriendlyDayTime,
  formatEcuadorFriendlyRange,
  formatUSD,
} from '../../../shared/utils/format'
import { useCancelMyReservation, useMyReservation, type PaymentMethod, type ReservationStatus } from '../api'
import { NextStepsCard } from '../components/NextStepsCard'
import { OrderActions } from '../components/OrderActions'
import { OrderStatusChip } from '../components/OrderStatusChip'
import { OrderTimeline, type OrderTimelineEvent } from '../components/OrderTimeline'
import { OrderSummaryAccordion } from '../components/OrderSummaryAccordion'
import { PickupCodeBlock } from '../components/PickupCodeBlock'
import { ReservationStatusBadge } from '../components/ReservationStatusBadge'
import { SellerRow } from '../components/SellerRow'
import { SuccessHero } from '../components/SuccessHero'
import { hasOfflineQrTicket } from '../offlineCache'
import { RESERVATION_STEPS } from '../summary'
import {
  formatTelHref,
  formatWhatsAppHref,
  getPaymentMethodLabel,
  getReservationSaleCountdownMeta,
  getReservationStatusDisplay,
} from '../constants'

/** "Efectivo, DeUna, transferencia o Peigo" */
function joinPaymentMethods(methods: PaymentMethod[]): string {
  const labels = methods.map((method, index) => {
    const label = getPaymentMethodLabel(method)
    return index > 0 && (method === 'CASH' || method === 'TRANSFER') ? label.toLowerCase() : label
  })
  if (labels.length === 0) return 'Pago acordado'
  if (labels.length === 1) return labels[0]
  return `${labels.slice(0, -1).join(', ')} o ${labels[labels.length - 1]}`
}

/** "La venta cierra hoy a las 23:00" / "mañana a las 23:00" / "el mié, 10 dic a las 23:00". */
function describeSaleClose(endsAtIso: string, nowMs: number): string | null {
  const moment = formatEcuadorFriendlyDayTime(endsAtIso, nowMs)
  if (!moment) return null
  const day = moment.day === 'Hoy' || moment.day === 'Mañana' ? moment.day.toLowerCase() : `el ${moment.day}`
  return `La venta cierra ${day} a las ${moment.time}`
}

interface StatusNoticeContent {
  tone: StatusNoticeTone
  icon: typeof InfoIcon
  title: string
  text: string
}

/**
 * Un solo mensaje por estado. Los strikes siguen las reglas del proyecto: cancelar dentro del plazo
 * y las cancelaciones o liberaciones del vendedor NO generan strike; solo el No-Show lo genera.
 */
function getStatusNotice(
  status: ReservationStatus,
  cancellationReason: string,
  sellerReason: string | null,
): StatusNoticeContent | null {
  const reason = cancellationReason.trim()
  switch (status) {
    case 'CANCELLED_BY_BUYER':
      if (reason === 'ACCOUNT_DELETED') {
        return { tone: 'neutral', icon: InfoIcon, title: 'Reserva cancelada', text: 'Esta reserva fue cancelada.' }
      }
      return {
        tone: 'success',
        icon: ShieldCheckIcon,
        title: 'Sin strike',
        text: 'Cancelaste dentro del plazo libre. Las unidades volvieron a la venta.',
      }
    case 'CANCELLED_BY_SELLER':
      return {
        tone: 'success',
        icon: ShieldCheckIcon,
        title: 'Sin strike',
        text:
          reason === 'SALE_CANCELLED'
            ? 'Quien vende canceló la venta. Esto no afecta tu cuenta.'
            : sellerReason
              ? `Quien vende liberó tu reserva. Motivo: ${sellerReason}`
              : 'Quien vende liberó tu reserva. Esto no afecta tu cuenta.',
      }
    case 'NO_SHOW':
      return {
        tone: 'warning',
        icon: AlertTriangleIcon,
        title: 'Se registró 1 strike',
        text: 'No se registró la entrega antes del cierre (2 horas después de terminar la venta).',
      }
    default:
      return null
  }
}

interface ReservationDetailLocationState {
  justCreated?: boolean
}

export function ReservationDetailPage() {
  const { id: reservationId } = useParams<{ id: string }>()
  const location = useLocation()
  const locationState = (location.state as ReservationDetailLocationState | null) ?? null
  const justCreated = Boolean(locationState?.justCreated)
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  // La celebración se decide una sola vez al entrar; luego se borra el estado de navegación
  // para que al recargar la página no vuelva a aparecer.
  const [showSuccessHero] = useState(justCreated)
  const [qrVisible, setQrVisible] = useState(location.hash === '#codigo-retiro')

  const isOnline = useOnlineStatus()
  const reservationQuery = useMyReservation(reservationId)
  const isOfflineView = !isOnline || Boolean(reservationQuery.data?.offlineCached)
  const penaltiesQuery = useMyPenalties(
    reservationQuery.data?.status === 'NO_SHOW' && isOnline,
  )
  const cancelMutation = useCancelMyReservation()
  const { nowMs } = useServerClock(reservationQuery.data?.server_time ?? null)
  usePageTitle(reservationQuery.data ? `Reserva ${reservationQuery.data.public_code}` : 'Detalle de reserva')

  // "Ver QR" desde Mis pedidos llega con #codigo-retiro: bajar directo al código cuando cargue.
  const hasReservationData = Boolean(reservationQuery.data)
  useEffect(() => {
    if (location.hash !== '#codigo-retiro' || !hasReservationData) return
    document.getElementById('codigo-retiro')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [location.hash, hasReservationData])

  // Se llega desde el botón "Confirmar reserva", que está abajo en la venta: sin esto la página se abre
  // ya bajada y la celebración (muñeco y confeti) pasa fuera de la pantalla. Se sube antes de pintar.
  useLayoutEffect(() => {
    if (!showSuccessHero) return
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [showSuccessHero])

  useEffect(() => {
    if (!justCreated) return
    navigate(`${location.pathname}${location.hash}`, { replace: true, state: null })
  }, [justCreated, navigate, location.pathname, location.hash])

  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [reviewSubmittedForId, setReviewSubmittedForId] = useState<string | null>(null)
  const [pendingRating, setPendingRating] = useState(0)

  if (!reservationId) {
    return (
      <div className="space-y-4">
        <BackButton to="/my-reservations" label="Mis pedidos" ariaLabel="Volver a mis pedidos" />
        <Alert variant="error" title="Pedido no especificado">
          No pudimos identificar la reserva solicitada.
        </Alert>
      </div>
    )
  }

  if (reservationQuery.isPending) {
    return (
      <div className="space-y-4">
        <BackButton to="/my-reservations" label="Mis pedidos" ariaLabel="Volver a mis pedidos" />
        <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Cargando detalle de tu reserva…</span>
          <Skeleton className="h-60 w-full rounded-3xl" />
          <Skeleton className="h-36 w-full rounded-3xl" />
          <Skeleton className="h-52 w-full rounded-3xl" />
        </div>
      </div>
    )
  }

  if (reservationQuery.isError) {
    return (
      <div className="space-y-4">
        <BackButton to="/my-reservations" label="Mis pedidos" ariaLabel="Volver a mis pedidos" />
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
  const timelineEvents: OrderTimelineEvent[] = [
    { label: 'Reserva confirmada', at: reservation.created_at, done: true },
    { label: 'Empieza la venta', at: reservation.sale.starts_at, done: nowMs >= saleStartMs },
    reservation.status === 'DELIVERED'
      ? { label: 'Pedido entregado', at: reservation.delivered_at, done: true, emphasis: true }
      : reservation.status === 'CANCELLED_BY_BUYER' || reservation.status === 'CANCELLED_BY_SELLER'
        ? { label: statusDisplay.label, at: reservation.cancelled_at, done: true, tone: 'muted', emphasis: true }
        : reservation.status === 'NO_SHOW'
          ? { label: 'No se retiró el pedido', at: null, done: true, tone: 'warning', emphasis: true }
          : { label: 'Cierra la venta', at: reservation.sale.ends_at, done: nowMs >= saleEndMs },
  ]
  // Si se reservó con la venta ya en curso, la reserva va después del inicio: se ordena por hora real.
  // En un pedido terminado no se muestran pasos que ya no van a ocurrir.
  const timeline = [...timelineEvents].filter((event) => reservation.status === 'CONFIRMED' || event.done).sort(
    (first, second) =>
      (first.at ? Date.parse(first.at) : Number.POSITIVE_INFINITY) -
      (second.at ? Date.parse(second.at) : Number.POSITIVE_INFINITY),
  )

  function handleConfirmCancel() {
    cancelMutation.mutate(reservation.id, {
      onSuccess: () => {
        // El detalle se actualiza solo (la API devuelve la reserva cancelada) y muestra "Sin strike".
        setCancelModalOpen(false)
      },
    })
  }

  const isConfirmed = reservation.status === 'CONFIRMED'
  const isCancelled =
    reservation.status === 'CANCELLED_BY_BUYER' || reservation.status === 'CANCELLED_BY_SELLER'
  const totalUnits = reservation.items.reduce((sum, line) => sum + line.quantity, 0)
  const saleStillOpen =
    (reservation.sale.phase === 'ACTIVE' || reservation.sale.phase === 'UPCOMING') &&
    Date.parse(reservation.sale.ends_at) > nowMs
  const saleClosesText = isCancelled && saleStillOpen ? describeSaleClose(reservation.sale.ends_at, nowMs) : null
  const statusNotice = getStatusNotice(reservation.status, reservation.cancellation_reason, statusDisplay.reasonText)
  const availableOffline = Boolean(user?.id && isConfirmed && hasOfflineQrTicket(user.id, reservation.id))

  const contactActions = visibleContactPhone ? (
    <>
      <a
        href={formatWhatsAppHref(visibleContactPhone)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Escribir por WhatsApp a ${reservation.seller.venture_name}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-700 transition duration-150 hover:bg-brand-100 active:scale-95"
      >
        <MessageCircleIcon className="h-5 w-5" />
      </a>
      <a
        href={formatTelHref(visibleContactPhone)}
        aria-label={`Llamar a ${reservation.seller.venture_name}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-solid text-white transition duration-150 hover:bg-brand-solid-hover active:scale-95"
      >
        <PhoneIcon className="h-5 w-5" />
      </a>
    </>
  ) : undefined

  return (
    <div className="space-y-4">
      <BackButton to="/my-reservations" label="Mis pedidos" ariaLabel="Volver a mis pedidos" />

      {reservation.offlineCached && (
        <Alert variant="warning" title="Modo sin conexión · Copia local">
          Estás viendo una copia guardada en tu dispositivo. Puedes mostrar tu código QR y el
          código manual al vendedor; los cambios de estado se sincronizarán al recuperar internet.
        </Alert>
      )}

      {reviewSubmitted && (
        <Alert variant="success" title="Gracias por tu reseña">
          Tu experiencia ya fue publicada en el perfil del emprendimiento.
        </Alert>
      )}

      {isConfirmed ? (
        showSuccessHero ? (
          <SuccessHero
            title="¡Reserva confirmada!"
            subtitle="Muestra tu código al retirar y paga directamente a quien vende."
            celebrate
          />
        ) : (
          <section className="space-y-4 rounded-3xl bg-surface p-5 shadow-soft">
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
              </div>
              {saleCountdownMeta && (
                <div className="shrink-0 rounded-2xl bg-canvas px-3 py-2 text-right">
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
            <ProgressSteps steps={RESERVATION_STEPS} currentIndex={2} label="Progreso de tu reserva" />
          </section>
        )
      ) : (
        // Pedido terminado (entregado, cancelado o no retirado): título = la venta, un solo mensaje de estado.
        <section className="card-enter space-y-4 rounded-3xl bg-surface p-5 shadow-soft">
          <OrderStatusChip status={reservation.status} cancellationReason={reservation.cancellation_reason} />
          <div>
            <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
              {reservation.sale.title}
            </h1>
            <p className="mt-1 text-sm text-ink-500">
              {reservation.seller.venture_name} · {totalUnits} {totalUnits === 1 ? 'producto' : 'productos'} ·{' '}
              {formatUSD(reservation.total_amount_snapshot)}
            </p>
          </div>

          {statusNotice && (
            <StatusNotice tone={statusNotice.tone} icon={statusNotice.icon} title={statusNotice.title}>
              {statusNotice.text}
            </StatusNotice>
          )}

          {saleClosesText && (
            <p className="flex items-center gap-1.5 text-[13px] text-ink-500">
              <ClockIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              {saleClosesText}
            </p>
          )}

          <Link
            to={`/sellers/${reservation.seller.id}`}
            aria-label={`Ver perfil de ${reservation.seller.venture_name}`}
            className="-mx-2 flex min-h-16 items-center gap-3 rounded-2xl px-2 transition duration-150 hover:bg-canvas active:scale-[0.98]"
          >
            <div className="min-w-0 flex-1">
              <SellerRow ventureName={reservation.seller.venture_name} logoUrl={null} prefix="" />
            </div>
            <ChevronRightIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-500" />
          </Link>
        </section>
      )}

      {reservation.status === 'DELIVERED' && (
        <section className="success-pop rounded-3xl bg-surface p-5 text-center shadow-soft">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-solid text-white">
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
                    className="group inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-ink-500 transition-colors hover:text-star"
                  >
                    <StarIcon className="h-8 w-8 fill-transparent transition-colors group-hover:fill-star" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-4 text-sm text-ink-700">{reviewIneligibilityMessage}</p>
          )}

          <Link
            to="/"
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-brand-solid px-5 text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
          >
            Volver al inicio
          </Link>
        </section>
      )}

      {reservation.status === 'NO_SHOW' && <NoShowDisputeCard strikeId={strikeId} />}

      {isConfirmed && (
        <section id="codigo-retiro" aria-label="Tu código de retiro" className="scroll-mt-20">
          <PickupCodeBlock
            variant="hero"
            publicCode={reservation.public_code}
            onToggleQr={() => setQrVisible((value) => !value)}
            qrVisible={qrVisible}
            availableOffline={availableOffline}
          />
          {/* El QR del equipo queda SIEMPRE montado (solo se pliega): al montarse guarda el ticket
              en el dispositivo para usarlo sin conexión. Esconderlo en un modal rompería eso. */}
          <div
            inert={!qrVisible}
            className={`grid transition-[grid-template-rows] duration-200 ease-out ${qrVisible ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
          >
            <div className="overflow-hidden">
              <ReservationQrCard
                reservationId={reservation.id}
                status={reservation.status}
                fallbackPublicCode={reservation.public_code}
              />
            </div>
          </div>
        </section>
      )}

      {isConfirmed && (
        <NextStepsCard
          title="Qué sigue"
          steps={[
            {
              icon: ClockIcon,
              title: 'Ve al retiro',
              detail: formatEcuadorFriendlyRange(reservation.sale.starts_at, reservation.sale.ends_at, nowMs),
            },
            { icon: MapPinIcon, title: 'Lugar', detail: reservation.sale.location_text },
            {
              icon: WalletIcon,
              title: 'Muestra tu código y paga',
              detail: `${joinPaymentMethods(reservation.sale.accepted_payment_methods)}, directo a quien vende`,
            },
          ]}
        />
      )}

      {isConfirmed && (
      <section className="rounded-3xl bg-surface p-4 shadow-soft">
        <SellerRow
          ventureName={reservation.seller.venture_name}
          logoUrl={null}
          prefix=""
          subtitle={reservation.sale.title}
          href={`/sellers/${reservation.seller.id}`}
          actions={contactActions}
        />
        {visibleContactPhone && (
          <p className="mt-2 text-xs text-ink-500">
            Por privacidad (LOPDP), el contacto solo se muestra mientras tu reserva está activa.
          </p>
        )}
      </section>
      )}

      <OrderSummaryAccordion
        lines={reservation.items}
        totalAmount={reservation.total_amount_snapshot}
        showUnits={isConfirmed}
        voided={isCancelled || reservation.status === 'NO_SHOW'}
        totalLabel={reservation.status === 'DELIVERED' ? 'Total pagado al retirar' : undefined}
      />

      {!isConfirmed && <OrderTimeline events={timeline} nowMs={nowMs} />}

      {(isCancelled || reservation.status === 'NO_SHOW') && (
        <OrderActions saleId={reservation.sale.id} canRebook={isCancelled && saleStillOpen} />
      )}

      {isConfirmed && (
        <div className="space-y-4 pt-2">
          <NoticeBanner>
            Si no retiras tu pedido, recibirás un <strong className="font-semibold">strike</strong>.
          </NoticeBanner>

          {/* Cancelar: discreto, lejos del código y con confirmación antes de ejecutar. */}
          <div className="flex flex-col items-center gap-0.5 pb-2 text-center">
            {isCancelWindowOpen ? (
              <>
                <button
                  type="button"
                  disabled={isOfflineView || cancelMutation.isPending}
                  onClick={() => {
                    cancelMutation.reset()
                    setCancelModalOpen(true)
                  }}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-sm font-semibold text-feedback-error transition duration-150 hover:bg-feedback-error-bg active:scale-[0.98] disabled:cursor-not-allowed disabled:text-ink-500 disabled:hover:bg-transparent"
                >
                  {isOfflineView ? 'Conéctate a internet para cancelar' : 'Cancelar reserva'}
                </button>
                <p className="text-xs text-ink-500">
                  Sin strike ·{' '}
                  <Countdown
                    targetIso={reservation.cancel_deadline_at}
                    serverTimeIso={reservation.server_time}
                    prefix="te quedan "
                    expiredLabel="plazo cerrado"
                    onExpire={() => void reservationQuery.refetch()}
                  />
                </p>
              </>
            ) : (
              <p className="text-xs text-ink-500">
                El plazo para cancelar sin strike cerró 30 minutos antes del fin de la venta.
              </p>
            )}
          </div>
        </div>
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
