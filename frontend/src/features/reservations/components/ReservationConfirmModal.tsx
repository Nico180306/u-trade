import { Alert, Badge, Button, Modal } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorSaleSchedule, formatUSD } from '../../../shared/utils/format'
import type { PublicSaleDetail, PublicSaleItem } from '../api'
import {
  calculateLineSubtotal,
  getPaymentMethodLabel,
  MAX_ACTIVE_RESERVATIONS_PER_BUYER,
} from '../constants'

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
  const totalUnits = selectedItems.reduce((sum, entry) => sum + entry.quantity, 0)

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isSubmitting) {
          onClose()
        }
      }}
      title="Confirmar reserva"
      description="Revisa los detalles de tu pedido antes de apartar el stock."
    >
      <div className="space-y-4">
        {justVerifiedEmail && (
          <Alert variant="success">
            ¡Correo verificado! Ya puedes confirmar tu reserva con un toque.
          </Alert>
        )}

        {Boolean(submitError) && <Alert variant="error">{getErrorMessage(submitError)}</Alert>}

        {/* Resumen de productos */}
        <div className="rounded-xl border border-line bg-canvas p-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
              Resumen ({totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'})
            </p>
            <p className="text-xs font-semibold text-ink-700">{sale.seller.venture_name}</p>
          </div>

          <ul className="mt-2.5 divide-y divide-line/70">
            {selectedItems.map(({ item, quantity }) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">{item.name}</p>
                  <p className="text-xs text-ink-500 tabular-nums">
                    {quantity} × {formatUSD(item.unit_price)}
                  </p>
                </div>
                <p className="shrink-0 font-bold text-ink-900 tabular-nums">
                  {formatUSD(calculateLineSubtotal(item.unit_price, quantity))}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">
            <span className="text-sm font-bold text-ink-900">Total a pagar al retirar</span>
            <span className="text-lg font-extrabold text-brand-700 tabular-nums">
              {formatUSD(totalAmount)}
            </span>
          </div>
        </div>

        {/* Datos de retiro y pago fuera de la app */}
        <dl className="space-y-2 rounded-xl border border-line bg-surface p-3.5 text-xs">
          <div>
            <dt className="font-bold uppercase tracking-wide text-ink-500">Horario de retiro</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">
              {formatEcuadorSaleSchedule(sale.starts_at, sale.ends_at)}
            </dd>
          </div>
          <div>
            <dt className="font-bold uppercase tracking-wide text-ink-500">Ubicación en campus</dt>
            <dd className="mt-0.5 font-semibold text-ink-900">{sale.location_text}</dd>
          </div>
          <div>
            <dt className="font-bold uppercase tracking-wide text-ink-500">
              Métodos de pago aceptados
            </dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {sale.accepted_payment_methods.map((method) => (
                <Badge key={method} variant="neutral">
                  {getPaymentMethodLabel(method)}
                </Badge>
              ))}
            </dd>
          </div>
        </dl>

        {/* Aviso pago externo y límite de 5 reservas */}
        <Alert variant="info" title="Pago presencial y reglas de reserva">
          <ul className="list-disc space-y-1 pl-4 text-xs">
            <li>
              <strong>Pago 100% fuera de U-Trade:</strong> acuerda y paga directamente al vendedor
              cuando retires tu pedido.
            </li>
            <li>
              Puedes mantener hasta <strong>{MAX_ACTIVE_RESERVATIONS_PER_BUYER} reservas activas</strong>{' '}
              simultáneas.
            </li>
            <li>
              Si cambias de planes, puedes cancelar sin strike hasta 30 min antes del cierre de la
              venta.
            </li>
          </ul>
        </Alert>

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            type="button"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={selectedItems.length === 0}
            onClick={onConfirm}
          >
            Confirmar reserva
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
