import { Badge } from '../../../shared/components'
import { AlertCircleIcon, CheckIcon, XIcon } from '../../../shared/components/icons'

function getPublicStockState(stock: number): 'available' | 'low' | 'empty' {
  if (stock <= 0) return 'empty'
  if (stock <= 3) return 'low'
  return 'available'
}

export function PublicStockBadge({ stock }: { stock: number }) {
  const state = getPublicStockState(stock)
  const label = state === 'empty' ? 'Agotado' : state === 'low' ? 'Últimas unidades' : 'Disponible'
  const StateIcon = state === 'empty' ? XIcon : state === 'low' ? AlertCircleIcon : CheckIcon

  return (
    <Badge
      variant={state === 'empty' ? 'neutral' : state === 'low' ? 'warning' : 'success'}
      className="shrink-0 whitespace-nowrap"
    >
      <StateIcon className="h-3.5 w-3.5" />
      {label}
      {stock > 0 ? ` · ${stock}` : ''}
    </Badge>
  )
}
