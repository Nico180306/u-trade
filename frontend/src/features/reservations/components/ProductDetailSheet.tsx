import { useState } from 'react'
import { QuantityStepper, Sheet } from '../../../shared/components'
import { PackageIcon } from '../../../shared/components/icons'
import { formatUSD } from '../../../shared/utils/format'
import type { PublicSaleItem } from '../api'
import { calculateLineSubtotal } from '../constants'

const LOW_STOCK_THRESHOLD = 3

export interface ProductDetailSheetProps {
  item: PublicSaleItem | null
  currentQuantity: number
  min: number
  max: number
  disabled: boolean
  onClose: () => void
  onConfirmQuantity: (nextQuantity: number) => void
}

interface ProductDetailSheetBodyProps {
  item: PublicSaleItem
  currentQuantity: number
  min: number
  max: number
  disabled: boolean
  onClose: () => void
  onConfirmQuantity: (nextQuantity: number) => void
}

function ProductDetailSheetBody({
  item,
  currentQuantity,
  min,
  max,
  disabled,
  onClose,
  onConfirmQuantity,
}: ProductDetailSheetBodyProps) {
  const isSoldOut = item.available_stock <= 0 || max <= 0
  const isLowStock = !isSoldOut && item.available_stock <= LOW_STOCK_THRESHOLD
  const initialDraft = isSoldOut ? 0 : currentQuantity > 0 ? Math.min(currentQuantity, max) : Math.min(1, max)
  const [draftQuantity, setDraftQuantity] = useState(initialDraft)

  const clampedDraft = isSoldOut ? 0 : Math.min(max, Math.max(min, draftQuantity))
  const subtotal = calculateLineSubtotal(item.unit_price, clampedDraft)
  const description = item.description.trim()

  const ctaLabel = isSoldOut
    ? 'Agotado'
    : disabled
      ? 'Es tu propia venta'
      : clampedDraft === 0
        ? currentQuantity > 0
          ? 'Quitar del pedido'
          : 'Elige una cantidad'
        : currentQuantity === 0
          ? `Añadir al pedido · ${formatUSD(subtotal)}`
          : `Actualizar pedido · ${formatUSD(subtotal)}`

  const ctaDisabled = disabled || isSoldOut || (currentQuantity === 0 && clampedDraft === 0)

  function handleConfirm() {
    if (ctaDisabled) return
    onConfirmQuantity(clampedDraft)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={item.name}
      footer={
        <div className="space-y-3">
          {!isSoldOut && !disabled && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-ink-500">Cantidad</p>
                <p className="text-sm font-semibold text-ink-900 tabular-nums">
                  {clampedDraft > 0 ? `Subtotal ${formatUSD(subtotal)}` : 'Sin unidades'}
                </p>
              </div>
              <QuantityStepper
                value={clampedDraft}
                min={min}
                max={max}
                itemName={item.name}
                disabled={disabled}
                onChange={setDraftQuantity}
              />
            </div>
          )}

          <button
            type="button"
            disabled={ctaDisabled}
            onClick={handleConfirm}
            className="flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-2xl bg-brand-solid px-4 py-2 text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-500 disabled:active:scale-100"
          >
            {ctaLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {item.image_url ? (
          <img
            src={item.image_url}
            alt={item.name}
            className={[
              'aspect-[4/3] w-full rounded-2xl bg-canvas object-cover',
              isSoldOut ? 'grayscale' : '',
            ].join(' ')}
          />
        ) : (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-2xl bg-canvas text-ink-500">
            <PackageIcon aria-hidden="true" className="h-9 w-9" />
            <span className="text-xs font-medium">Sin foto disponible</span>
          </div>
        )}

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-display text-2xl font-bold text-brand-700 tabular-nums">
            {formatUSD(item.unit_price)}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={[
                'rounded-full px-2.5 py-1 font-semibold',
                isSoldOut
                  ? 'bg-canvas text-ink-700'
                  : isLowStock
                    ? 'bg-accent-100 text-accent-800'
                    : 'bg-brand-50 text-brand-700',
              ].join(' ')}
            >
              {isSoldOut
                ? 'Agotado'
                : isLowStock
                  ? `Quedan ${item.available_stock}`
                  : `${item.available_stock} disponibles`}
            </span>
            <span className="rounded-full bg-canvas px-2.5 py-1 font-medium text-ink-700">
              Máx. {item.max_per_buyer} por persona
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-canvas p-4">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Descripción</p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-700">
            {description || 'Este producto no tiene descripción adicional.'}
          </p>
        </div>
      </div>
    </Sheet>
  )
}

export function ProductDetailSheet({
  item,
  currentQuantity,
  min,
  max,
  disabled,
  onClose,
  onConfirmQuantity,
}: ProductDetailSheetProps) {
  if (!item) return null

  return (
    <ProductDetailSheetBody
      key={`${item.id}-${currentQuantity}`}
      item={item}
      currentQuantity={currentQuantity}
      min={min}
      max={max}
      disabled={disabled}
      onClose={onClose}
      onConfirmQuantity={onConfirmQuantity}
    />
  )
}
