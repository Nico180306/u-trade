import { Badge } from '../../../shared/components'
import type { ReservationStatus } from '../api'
import { getReservationStatusDisplay } from '../constants'

export interface ReservationStatusBadgeProps {
  status: ReservationStatus
  cancellationReason: string
  audience?: 'buyer' | 'seller'
  className?: string
}

const DOT_CLASSES: Record<ReservationStatus, string> = {
  CONFIRMED: 'bg-sky-600 dark:bg-sky-400',
  DELIVERED: 'bg-emerald-600 dark:bg-emerald-400',
  CANCELLED_BY_BUYER: 'bg-ink-500',
  CANCELLED_BY_SELLER: 'bg-amber-600 dark:bg-amber-400',
  NO_SHOW: 'bg-rose-600 dark:bg-rose-400',
}

export function ReservationStatusBadge({
  status,
  cancellationReason,
  audience = 'buyer',
  className = '',
}: ReservationStatusBadgeProps) {
  const display = getReservationStatusDisplay(status, cancellationReason, audience)

  return (
    <Badge variant={display.variant} className={className}>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT_CLASSES[status]}`} />
      <span>{display.label}</span>
    </Badge>
  )
}
