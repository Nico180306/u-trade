import { useState } from 'react'
import { Alert, Button, Modal, ProgressSteps } from '../../../shared/components'
import { ChevronDownIcon, ClockIcon, MapPinIcon } from '../../../shared/components/icons'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorSaleSchedule, formatUSD } from '../../../shared/utils/format'
import type { PublicSaleDetail, PublicSaleItem } from '../api'
import { calculateLineSubtotal, MAX_ACTIVE_RESERVATIONS_PER_BUYER } from '../constants'
import { describePaymentAtPickup, describeReservedItems, RESERVATION_STEPS } from '../summary'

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
  onClose: () => void
  onConfirm: () => void
}

export function ReservationConfirmModal({
  open,
  sale,
  selectedItems,
  totalAmount,
  isSubmitting,
  submitError,
  justVerifiedEmail = false,
  onClose,
  onConfirm,
}: ReservationConfirmModalProps) {
  const [acceptedPickupRules, setAcceptedPickupRules] = useState(false)
  const itemsSentence = describeReservedItems(
    selectedItems.map(({ item, quantity }) => ({ name: item.name, quantity })),
  )
  const canConfirm = acceptedPickupRules && selectedItems.length > 0

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isSubmitting) {
          onClose()
        }
      }}
      title="Confirmar reserva"
      description="Revisa los detalles antes de apartar el stock."
    >
      <div className="space-y-5">
        <ProgressSteps steps={RESERVATION_STEPS} currentIndex={1} label="Progreso de tu reserva" />

        {justVerifiedEmail && (
          <Alert variant="success">¡Correo verificado! Ya puedes confirmar tu reserva.</Alert>
        )}

        {Boolean(submitError) && <Alert variant="error">{getErrorMessage(submitError)}</Alert>}

        <p className="text-base leading-relaxed text-ink-900">
          Vas a reservar <strong>{itemsSentence}</strong> a <strong>{sale.seller.venture_name}</strong> por{' '}
          <strong className="text-brand-700">{formatUSD(totalAmount)}</strong>.{' '}
          {describePaymentAtPickup(sale.accepted_payment_methods)}
        </p>

        <section aria-label="Detalle del pedido">
          <ul className="divide-y divide-line border-y border-line">
            {selectedItems.map(({ item, quantity }) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">{item.name}</p>
                  <p className="text-xs text-ink-500 tabular-nums">
                    {quantity} × {formatUSD(item.unit_price)}
                  </p>
                </div>
                <p className="shrink-0 font-semibold text-ink-900 tabular-nums">
                  {formatUSD(calculateLineSubtotal(item.unit_price, quantity))}
                </p>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between pt-2.5">
            <span className="text-sm font-semibold text-ink-900">Total a pagar al retirar</span>
            <span className="font-display text-xl font-semibold text-brand-700 tabular-nums">
              {formatUSD(totalAmount)}
            </span>
          </div>
        </section>

        <dl className="space-y-2 text-sm">
          <div className="flex items-start gap-2">
            <dt className="sr-only">Horario de retiro</dt>
            <ClockIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
            <dd className="font-semibold text-ink-900">{formatEcuadorSaleSchedule(sale.starts_at, sale.ends_at)}</dd>
          </div>
          <div className="flex items-start gap-2">
            <dt className="sr-only">Lugar de retiro</dt>
            <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
            <dd className="text-ink-700">{sale.location_text}</dd>
          </div>
        </dl>

        <details className="group rounded-xl border border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
            Reglas de tu reserva
            <ChevronDownIcon className="h-4 w-4 shrink-0 text-ink-500 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="list-disc space-y-1.5 border-t border-line px-3 py-3 pl-7 text-sm text-ink-700">
            <li>U-Trade no cobra ni procesa pagos: pagas directamente a quien vende.</li>
            <li>Puedes cancelar sin strike hasta 30 minutos antes de que cierre la venta.</li>
            <li>Si no retiras tu pedido, se registra un strike automático.</li>
            <li>Puedes tener hasta {MAX_ACTIVE_RESERVATIONS_PER_BUYER} reservas activas al mismo tiempo.</li>
          </ul>
        </details>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink-700">
          <input
            type="checkbox"
            checked={acceptedPickupRules}
            onChange={(event) => setAcceptedPickupRules(event.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded accent-brand-700"
          />
          <span>Entiendo que pago al retirar y que, si no retiro mi pedido, recibo un strike.</span>
        </label>

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            type="button"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={!canConfirm}
            onClick={onConfirm}
          >
            {acceptedPickupRules ? `Confirmar reserva · ${formatUSD(totalAmount)}` : 'Marca la casilla para confirmar'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            disabled={isSubmitting}
            onClick={onClose}
          >
            Volver
          </Button>
        </div>
      </div>
    </Modal>
  )
}
