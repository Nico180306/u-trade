import { useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { Alert, BottomSheet, ProgressSteps } from '../../../shared/components'
import { AlertCircleIcon, CheckIcon, ClockIcon, MapPinIcon, QrCodeIcon, WalletIcon } from '../../../shared/components/icons'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorFriendlyRange } from '../../../shared/utils/format'
import { InfoRow } from '../../public-discovery/components/InfoRow'
import { PaymentMethods } from '../../public-discovery/components/PaymentMethods'
import { PAYMENT_LABELS } from '../../public-discovery/paymentLabels'
import type { PublicSaleDetail, PublicSaleItem } from '../api'
import { MAX_ACTIVE_RESERVATIONS_PER_BUYER } from '../constants'
import { RESERVATION_STEPS } from '../summary'
import { ConsentCheckbox } from './ConsentCheckbox'
import { OrderSummaryCard } from './OrderSummaryCard'
import { RulesAccordion } from './RulesAccordion'
import { SellerRow } from './SellerRow'
import { Spinner } from '../../../shared/components/Spinner'

export interface SelectedSaleItem {
  item: PublicSaleItem
  quantity: number
}

export interface ReservationConfirmModalProps {
  open: boolean
  sale: PublicSaleDetail
  selectedItems: SelectedSaleItem[]
  totalAmount: number
  isSubmitting: boolean
  submitError: unknown
  justVerifiedEmail?: boolean
  /** La reserva ya se creó: se muestra la confirmación breve antes de ir al paso 3. */
  succeeded?: boolean
  onClose: () => void
  onConfirm: () => void
}

/** Errores en los que conviene volver a la lista de productos en lugar de reintentar. */
const STOCK_ERROR_CODES = new Set(['INSUFFICIENT_STOCK', 'MAX_PER_BUYER_EXCEEDED'])

const RULES = [
  'U-Trade no cobra ni procesa pagos: pagas directamente a quien vende.',
  'Puedes cancelar sin strike hasta 30 minutos antes de que cierre la venta.',
  'Si no retiras tu pedido, se registra un strike automático.',
  `Puedes tener hasta ${MAX_ACTIVE_RESERVATIONS_PER_BUYER} reservas activas al mismo tiempo.`,
]

export function ReservationConfirmModal({
  open,
  sale,
  selectedItems,
  totalAmount,
  isSubmitting,
  submitError,
  justVerifiedEmail = false,
  succeeded = false,
  onClose,
  onConfirm,
}: ReservationConfirmModalProps) {
  const [acceptedPickupRules, setAcceptedPickupRules] = useState(false)
  const [showConsentWarning, setShowConsentWarning] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const [nowMs] = useState(() => Date.now())
  const consentRef = useRef<HTMLInputElement>(null)

  const isStockError = submitError instanceof ApiError && STOCK_ERROR_CODES.has(submitError.code)
  const canConfirm = acceptedPickupRules && selectedItems.length > 0
  const dismissible = !isSubmitting && !succeeded

  function handleConsentChange(checked: boolean) {
    setAcceptedPickupRules(checked)
    if (checked) {
      setShowConsentWarning(false)
    }
  }

  function handlePrimaryAction() {
    if (isSubmitting) return
    if (isStockError) {
      onClose()
      return
    }
    if (!canConfirm) {
      setShowConsentWarning(true)
      setShakeKey((value) => value + 1)
      consentRef.current?.focus({ preventScroll: true })
      consentRef.current?.closest('label')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      return
    }
    onConfirm()
  }

  const primaryLabel = isSubmitting
    ? 'Reservando...'
    : isStockError
      ? 'Revisar productos'
      : acceptedPickupRules
        ? 'Confirmar reserva · Pagas al retirar'
        : 'Marca la casilla para confirmar'
  const primaryLooksEnabled = isSubmitting || isStockError || canConfirm

  const pickupSchedule = formatEcuadorFriendlyRange(sale.starts_at, sale.ends_at, nowMs)
  const paymentMethodsSummary =
    sale.accepted_payment_methods.length > 0
      ? sale.accepted_payment_methods.map((method) => PAYMENT_LABELS[method] ?? method).join(', ')
      : 'Pago acordado con el vendedor'

  const footer = succeeded ? undefined : (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handlePrimaryAction}
        disabled={isSubmitting}
        aria-disabled={!primaryLooksEnabled || undefined}
        aria-busy={isSubmitting || undefined}
        className={[
          'flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-2 text-center text-[15px] leading-tight font-semibold sm:text-base',
          'transition-[background-color,color,transform] duration-200 active:scale-[0.98]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          primaryLooksEnabled ? 'bg-brand-solid text-white hover:bg-brand-solid-hover' : 'bg-line text-ink-700',
          isSubmitting ? 'cursor-wait active:scale-100' : '',
        ].join(' ')}
      >
        {isSubmitting ? (
          <Spinner size="sm" label={null} />
        ) : (
          canConfirm && !isStockError && <CheckIcon className="h-5 w-5 shrink-0" strokeWidth={2.5} />
        )}
        <span>{primaryLabel}</span>
      </button>
      <button
        type="button"
        onClick={onClose}
        disabled={isSubmitting}
        className="h-11 w-full cursor-pointer rounded-2xl text-[15px] font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:text-ink-500"
      >
        Volver
      </button>
    </div>
  )

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={dismissible}
      title={succeeded ? 'Todo listo' : 'Confirmar reserva'}
      description={succeeded ? undefined : 'Revisa los detalles antes de apartar el stock.'}
      footer={footer}
    >
      {succeeded ? (
        <div role="status" className="flex flex-col items-center py-8 text-center">
          <span className="success-pop flex h-16 w-16 items-center justify-center rounded-full bg-brand-solid text-white">
            <CheckIcon className="check-pop h-8 w-8" strokeWidth={3} />
          </span>
          <p className="mt-4 font-display text-xl font-bold text-ink-900">¡Reserva confirmada!</p>
          <p className="mt-1 text-sm text-ink-500">Te llevamos a tu código de retiro…</p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <ProgressSteps
            steps={RESERVATION_STEPS}
            currentIndex={1}
            label="Progreso de tu reserva"
            variant="compact"
          />

          {Boolean(submitError) && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl bg-feedback-error-bg p-4 text-sm leading-snug text-feedback-error"
            >
              <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                {getErrorMessage(submitError)}
                {isStockError && <span className="mt-1 block text-ink-700">Ajusta las cantidades y vuelve a intentar.</span>}
              </p>
            </div>
          )}

          {justVerifiedEmail && !submitError && (
            <Alert variant="success">¡Correo verificado! Ya puedes confirmar tu reserva.</Alert>
          )}

          <SellerRow
            ventureName={sale.seller.venture_name}
            logoUrl={sale.seller.logo_url}
            avgRating={sale.seller.avg_rating}
            reviewsCount={sale.seller.reviews_count}
          />

          <OrderSummaryCard lines={selectedItems} totalAmount={totalAmount} />

          <dl className="flex flex-col gap-4">
            <InfoRow
              icon={ClockIcon}
              label="Horario de retiro"
              value={
                <>
                  {pickupSchedule}
                  <span className="block text-xs font-normal text-ink-500">Hora de Ecuador (UTC-5)</span>
                </>
              }
            />
            <InfoRow icon={MapPinIcon} label="Lugar de retiro" value={sale.location_text} />
          </dl>

          <PaymentMethods
            methods={sale.accepted_payment_methods}
            note="Pagas directamente a quien vende al retirar."
          />

          <section aria-label="Qué pasa al confirmar" className="rounded-2xl bg-brand-50/70 p-4 ring-1 ring-brand-100">
            <p className="text-xs font-bold tracking-wide text-brand-800 uppercase">¿Qué pasa al confirmar?</p>
            <ol className="mt-3 space-y-2.5 text-sm leading-snug text-ink-700">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-brand-700 shadow-xs">
                  <CheckIcon aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
                <span>
                  <strong className="font-semibold text-ink-900">Apartas sin cobro en línea.</strong> No se pide tarjeta ni pago dentro de la app.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-brand-700 shadow-xs">
                  <QrCodeIcon aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
                <span>
                  <strong className="font-semibold text-ink-900">Recibes tu código QR al instante en Pedidos</strong> para mostrarlo al retirar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-brand-700 shadow-xs">
                  <WalletIcon aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
                <span>
                  <strong className="font-semibold text-ink-900">Pagas directo al vendedor al retirar</strong> en{' '}
                  <span className="font-medium text-ink-900">{sale.location_text}</span> ({pickupSchedule} · {paymentMethodsSummary}).
                </span>
              </li>
            </ol>
          </section>

          <RulesAccordion title="Reglas de tu reserva" summary="Pago al retirar · Strike si no retiras">
            <ul className="space-y-2 px-4 pt-1 pb-4 pl-16 text-sm leading-snug text-ink-700">
              {RULES.map((rule) => (
                <li key={rule} className="relative before:absolute before:top-[0.5em] before:-left-3 before:h-1.5 before:w-1.5 before:rounded-full before:bg-brand-500">
                  {rule}
                </li>
              ))}
            </ul>
          </RulesAccordion>

          <ConsentCheckbox
            ref={consentRef}
            checked={acceptedPickupRules}
            onChange={handleConsentChange}
            invalid={showConsentWarning && !acceptedPickupRules}
            shakeKey={shakeKey}
            errorMessage="Marca la casilla para confirmar tu reserva."
          >
            Entiendo que pago al retirar y que, si no retiro mi pedido, recibo un{' '}
            <strong className="font-semibold text-ink-900">strike</strong>.
          </ConsentCheckbox>
        </div>
      )}
    </BottomSheet>
  )
}
