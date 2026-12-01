import { Badge } from '../../../shared/components'

function getPublicStockState(stock: number): 'available' | 'low' | 'empty' {
  if (stock <= 0) return 'empty'
  if (stock <= 3) return 'low'
  return 'available'
}

export function PublicStockBadge({ stock }: { stock: number }) {
  const state = getPublicStockState(stock)
  const label = state === 'empty' ? 'Agotado' : state === 'low' ? 'Últimas unidades' : 'Disponible'
  const icon = state === 'empty' ? '×' : state === 'low' ? '!' : '✓'

  return (
    <Badge
      variant={state === 'empty' ? 'neutral' : state === 'low' ? 'warning' : 'success'}
      className="shrink-0 whitespace-nowrap"
    >
      <span aria-hidden="true">{icon}</span>
      {label}
      {stock > 0 ? ` · ${stock}` : ''}
    </Badge>
  )
}
