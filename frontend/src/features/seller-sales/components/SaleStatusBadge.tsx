import { Badge } from '../../../shared/components'
import type { Sale } from '../api'
import { getSalePhaseBadgeMeta } from '../constants'

export interface SaleStatusBadgeProps {
  sale: Pick<Sale, 'status' | 'phase'>
}

export function SaleStatusBadge({ sale }: SaleStatusBadgeProps) {
  const meta = getSalePhaseBadgeMeta(sale)

  return (
    <Badge variant={meta.variant}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
    </Badge>
  )
}
