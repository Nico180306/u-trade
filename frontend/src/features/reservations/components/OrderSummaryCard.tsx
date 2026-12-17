import { useState } from 'react'
import { AnimatedNumber } from '../../../shared/components/AnimatedNumber'
import { ShoppingBagIcon } from '../../../shared/components/icons'
import { formatUSD } from '../../../shared/utils/format'
import type { PublicSaleItem } from '../api'
import { calculateLineSubtotal } from '../constants'

export interface OrderSummaryLine {
  item: PublicSaleItem
  quantity: number
}

export interface OrderSummaryCardProps {
  lines: OrderSummaryLine[]
  totalAmount: number
}

function ItemThumbnail({ imageUrl, name }: { imageUrl: string; name: string }) {
  const [failed, setFailed] = useState(false)

  if (!imageUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"
      >
        <ShoppingBagIcon className="h-5 w-5" />
      </span>
    )
  }

  return (
    <img
      src={imageUrl}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-xl object-cover"
    />
  )
}

export function OrderSummaryCard({ lines, totalAmount }: OrderSummaryCardProps) {
  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0)

  return (
    <section aria-labelledby="order-summary-heading" className="rounded-2xl bg-canvas p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="order-summary-heading" className="text-[15px] font-semibold text-ink-900">
          Tu pedido
        </h3>
        <span className="text-xs text-ink-500 tabular-nums">
          {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
        </span>
      </div>

      <ul className="mt-3 space-y-3">
        {lines.map(({ item, quantity }) => (
          <li key={item.id} className="flex items-center gap-3">
            <ItemThumbnail imageUrl={item.image_url} name={item.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-ink-900">{item.name}</p>
              <p className="text-xs text-ink-500 tabular-nums">
                {quantity} × {formatUSD(item.unit_price)}
              </p>
            </div>
            <p className="shrink-0 text-[15px] font-semibold text-ink-900 tabular-nums">
              {formatUSD(calculateLineSubtotal(item.unit_price, quantity))}
            </p>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-line pt-3">
        <span className="text-[15px] text-ink-700">Total a pagar al retirar</span>
        <AnimatedNumber value={totalAmount} format="usd" className="font-display text-2xl font-bold text-brand-700" />
      </div>
    </section>
  )
}
