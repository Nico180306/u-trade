import type { ReservationStatus } from '../api'
import { getReservationStatusDisplay } from '../constants'

export interface OrderStatusChipProps {
  status: ReservationStatus
  cancellationReason: string
  /** Fase de la venta: con la reserva confirmada y la venta en curso, el pedido está "Listo para retirar". */
  salePhase?: string | null
}

type ChipTone = 'confirmed' | 'ready' | 'delivered' | 'problem'

const TONE_CLASSES: Record<ChipTone, { chip: string; dot: string }> = {
  confirmed: { chip: 'bg-brand-50 text-brand-700', dot: 'bg-brand-500' },
  ready: { chip: 'bg-brand-solid text-white', dot: 'bg-brand-mint' },
  delivered: { chip: 'bg-canvas text-ink-700', dot: 'bg-ink-500' },
  problem: { chip: 'bg-feedback-error-bg text-feedback-error', dot: 'bg-feedback-error' },
}

/** Un solo chip de estado con punto de color. Las etiquetas salen de la misma tabla que el resto de la app. */
export function OrderStatusChip({ status, cancellationReason, salePhase }: OrderStatusChipProps) {
  const display = getReservationStatusDisplay(status, cancellationReason, 'buyer')

  let tone: ChipTone
  let label = display.label
  if (status === 'CONFIRMED') {
    tone = salePhase === 'ACTIVE' ? 'ready' : 'confirmed'
    if (salePhase === 'ACTIVE') label = 'Listo para retirar'
  } else if (status === 'NO_SHOW') {
    tone = 'problem'
    label = 'No retirada'
  } else {
    // Entregada o cancelada: gris. Cancelar no es un error.
    tone = 'delivered'
  }

  const classes = TONE_CLASSES[tone]
  return (
    <span
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap ${classes.chip}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${classes.dot}`} />
      {label}
    </span>
  )
}
