import { useId, useState } from 'react'
import { ChevronDownIcon } from '../../../shared/components/icons'
import { formatUSD } from '../../../shared/utils/format'
import type { Reservation } from '../api'
import { calculateLineSubtotal } from '../constants'

export interface OrderSummaryAccordionProps {
  lines: Reservation['items']
  totalAmount: string
  defaultOpen?: boolean
  /** Muestra "· 3 productos" en la cabecera (se oculta si ya aparece en otro lado). */
  showUnits?: boolean
  /** Pedido cancelado o no retirado: total tachado con "No se cobra". */
  voided?: boolean
  totalLabel?: string
}

/** "Resumen · 2 productos · $34,00", colapsado por defecto. */
export function OrderSummaryAccordion({
  lines,
  totalAmount,
  defaultOpen = false,
  showUnits = true,
  voided = false,
  totalLabel = 'Total a pagar al retirar',
}: OrderSummaryAccordionProps) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  const units = lines.reduce((sum, line) => sum + line.quantity, 0)

  return (
    <section className="rounded-3xl bg-surface shadow-soft">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-3xl px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        {showUnits ? (
          <span className="min-w-0 flex-1 text-[15px] text-ink-700">
            <span className="font-semibold text-ink-900">Resumen</span>
            {' · '}
            {units} {units === 1 ? 'producto' : 'productos'}
            {' · '}
            <span className="font-semibold text-ink-900 tabular-nums">{formatUSD(totalAmount)}</span>
          </span>
        ) : (
          <span className="flex min-w-0 flex-1 items-center justify-between gap-3 text-[15px]">
            <span className="font-semibold text-ink-900">Resumen</span>
            <span
              className={`font-semibold tabular-nums ${voided ? 'text-ink-500 line-through' : 'text-ink-900'}`}
            >
              {formatUSD(totalAmount)}
            </span>
          </span>
        )}
        <ChevronDownIcon
          className={`h-5 w-5 shrink-0 text-ink-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <div
        id={panelId}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden">
          <ul className="space-y-3 px-5">
            {lines.map((line) => (
              <li key={line.id} className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700 tabular-nums">
                  {line.quantity}×
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium text-ink-900">{line.item_name_snapshot}</p>
                  <p className="text-xs text-ink-500 tabular-nums">
                    {line.quantity} × {formatUSD(line.unit_price_snapshot)}
                  </p>
                </div>
                <p className="shrink-0 text-[15px] font-semibold text-ink-900 tabular-nums">
                  {formatUSD(calculateLineSubtotal(line.unit_price_snapshot, line.quantity))}
                </p>
              </li>
            ))}
          </ul>
          {voided ? (
            <div className="mt-4 flex items-center justify-between gap-3 px-5 pb-5">
              <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-700">No se cobra</span>
              <span className="font-display text-xl font-bold text-ink-500 tabular-nums line-through">
                <span className="sr-only">Total sin cobro: </span>
                {formatUSD(totalAmount)}
              </span>
            </div>
          ) : (
            <div className="mt-4 flex items-center justify-between gap-3 px-5 pb-5">
              <span className="text-[15px] text-ink-700">{totalLabel}</span>
              <span className="font-display text-xl font-bold text-brand-700 tabular-nums">{formatUSD(totalAmount)}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
