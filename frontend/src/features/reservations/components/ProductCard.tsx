import { QuantityStepper } from '../../../shared/components'
import { AnimatedNumber } from '../../../shared/components/AnimatedNumber'
import { PlusIcon } from '../../../shared/components/icons'
import { formatUSD } from '../../../shared/utils/format'
import type { PublicSaleItem } from '../api'
import { calculateLineSubtotal } from '../constants'

const LOW_STOCK_THRESHOLD = 3

export interface ProductCardProps {
  item: PublicSaleItem
  quantity: number
  min: number
  max: number
  disabled: boolean
  onQuantityChange: (nextQuantity: number) => void
}

export function ProductCard({ item, quantity, min, max, disabled, onQuantityChange }: ProductCardProps) {
  const isSoldOut = item.available_stock <= 0 || max <= 0
  const isLowStock = !isSoldOut && item.available_stock <= LOW_STOCK_THRESHOLD
  const isSelected = quantity > 0

  return (
    <article
      className={[
        'flex gap-4 rounded-3xl bg-surface p-4 shadow-soft transition duration-200',
        isSelected ? 'ring-1 ring-brand-500/40' : '',
      ].join(' ')}
    >
      {item.image_url ? (
        <img
          src={item.image_url}
          alt={item.name}
          loading="lazy"
          decoding="async"
          className={['h-24 w-24 shrink-0 rounded-2xl object-cover', isSoldOut ? 'grayscale' : ''].join(' ')}
        />
      ) : (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-canvas text-xs font-medium text-ink-500">
          Sin foto
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink-900">{item.name}</h3>
        <p className="mt-0.5 font-display text-xl font-semibold leading-tight text-brand-700 tabular-nums">
          {formatUSD(item.unit_price)}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
          <span>Máx. {item.max_per_buyer} por persona</span>
          {isLowStock && (
            <span className="rounded-full bg-accent-100 px-2 py-0.5 font-semibold text-accent-800">
              Quedan <AnimatedNumber value={item.available_stock} />
            </span>
          )}
          {isSoldOut && <span className="rounded-full bg-canvas px-2 py-0.5 font-semibold text-ink-700">Agotado</span>}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <p className="text-xs font-semibold text-brand-700 tabular-nums">
            {quantity > 1 ? `Subtotal ${formatUSD(calculateLineSubtotal(item.unit_price, quantity))}` : ''}
          </p>
          {quantity === 0 ? (
            <button
              type="button"
              onClick={() => onQuantityChange(1)}
              disabled={disabled || isSoldOut}
              aria-label={`Agregar ${item.name}`}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-brand-700 px-4 text-sm font-semibold text-white transition duration-150 hover:bg-brand-900 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-500 disabled:active:scale-100"
            >
              {!isSoldOut && <PlusIcon className="h-4 w-4" />}
              {isSoldOut ? 'Agotado' : 'Agregar'}
            </button>
          ) : (
            <QuantityStepper
              value={quantity}
              min={min}
              max={max}
              itemName={item.name}
              disabled={disabled}
              onChange={onQuantityChange}
            />
          )}
        </div>
      </div>
    </article>
  )
}
