import { useState } from 'react'
import { AnimatedNumber } from '../../../../shared/components/AnimatedNumber'
import { OverflowMenu, type OverflowMenuItem } from '../../../../shared/components/OverflowMenu'
import { EyeIcon, EyeOffIcon, PackageIcon, PencilIcon, TrashIcon } from '../../../../shared/components/icons'
import { getErrorMessage } from '../../../../shared/utils/errorMessages'
import { formatUSD } from '../../../../shared/utils/format'
import type { SaleItem } from '../../api'

export interface ProductRowProps {
  item: SaleItem
  editable: boolean
  /** Venta publicada en curso o próxima: muestra −1 / +1 / +5. */
  stockAdjustable: boolean
  isPublished: boolean
  isAdjustingStock: boolean
  adjustingDelta: number | null
  adjustError: unknown
  isDeleting: boolean
  deleteError: unknown
  isToggling: boolean
  toggleError: unknown
  onAdjustStock: (itemId: string, delta: number) => void
  onEdit: (item: SaleItem) => void
  onToggleActive: (item: SaleItem) => void
  onDelete: (itemId: string) => void
}

const DELTA_OPTIONS = [-1, 1, 5] as const

/** Fila de producto: miniatura, nombre, precio y stock; acciones en el menú de tres puntos. */
export function ProductRow({
  item,
  editable,
  stockAdjustable,
  isPublished,
  isAdjustingStock,
  adjustingDelta,
  adjustError,
  isDeleting,
  deleteError,
  isToggling,
  toggleError,
  onAdjustStock,
  onEdit,
  onToggleActive,
  onDelete,
}: ProductRowProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const busy = isDeleting || isToggling

  const stockText = isPublished ? (
    <>
      Quedan <AnimatedNumber value={item.available_stock} /> de <AnimatedNumber value={item.initial_stock} /> · Máx.{' '}
      {item.max_per_buyer}
    </>
  ) : (
    `Stock ${item.initial_stock} · Máx. ${item.max_per_buyer}`
  )

  const menuItems: OverflowMenuItem[] = editable
    ? [
        { key: 'edit', label: 'Editar', icon: PencilIcon, disabled: busy, onSelect: () => onEdit(item) },
        {
          key: 'toggle',
          label: item.is_active ? 'Desactivar' : 'Activar',
          icon: item.is_active ? EyeOffIcon : EyeIcon,
          disabled: busy,
          onSelect: () => onToggleActive(item),
        },
        { key: 'delete', label: 'Eliminar', icon: TrashIcon, tone: 'danger', disabled: busy, onSelect: () => setConfirmingDelete(true) },
      ]
    : []

  const errorMessage = [adjustError, deleteError, toggleError].find(Boolean)

  return (
    <article className={`rounded-2xl bg-canvas p-3 transition-opacity ${item.is_active ? '' : 'opacity-75'}`}>
      <div className="flex min-h-14 items-center gap-3">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-surface">
          {item.image_url ? (
            <img src={item.image_url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-ink-500">
              <PackageIcon aria-hidden="true" className="h-6 w-6" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold text-ink-900">{item.name}</h3>
            {!item.is_active && (
              <span className="shrink-0 rounded-full bg-line px-2 py-0.5 text-[11px] font-semibold text-ink-700">Oculto</span>
            )}
          </div>
          <p className="text-[15px] font-bold text-brand-700 tabular-nums">{formatUSD(item.unit_price)}</p>
          <p className="truncate text-[13px] text-ink-500 tabular-nums">{stockText}</p>
        </div>

        {isToggling || isDeleting ? (
          <span aria-label="Guardando" className="flex h-10 w-10 items-center justify-center">
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
          </span>
        ) : (
          <OverflowMenu size="sm" label={`Acciones de ${item.name}`} items={menuItems} />
        )}
      </div>

      {stockAdjustable && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-ink-700">Ajustar stock</span>
          <div role="group" aria-label={`Ajustar stock de ${item.name}`} className="flex items-center gap-1.5">
            {DELTA_OPTIONS.map((delta) => {
              const cannotDecrement = delta < 0 && (item.available_stock + delta < 0 || item.initial_stock + delta < 1)
              const loading = isAdjustingStock && adjustingDelta === delta
              return (
                <button
                  key={delta}
                  type="button"
                  disabled={isAdjustingStock || cannotDecrement}
                  aria-label={
                    delta < 0 ? `Restar ${Math.abs(delta)} unidad` : `Sumar ${delta} ${delta === 1 ? 'unidad' : 'unidades'}`
                  }
                  onClick={() => onAdjustStock(item.id, delta)}
                  className="inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full bg-surface px-3 text-sm font-bold text-ink-900 shadow-xs transition duration-150 hover:bg-brand-50 active:scale-95 disabled:cursor-not-allowed disabled:text-ink-500 disabled:shadow-none"
                >
                  {loading ? '…' : delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {confirmingDelete && (
        <div role="alertdialog" aria-label="Confirmar eliminación" className="card-enter mt-3 flex items-center justify-between gap-2 rounded-xl bg-feedback-error-bg px-3 py-2">
          <p className="text-[13px] font-medium text-feedback-error">¿Eliminar este producto?</p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmingDelete(false)}
              className="min-h-11 cursor-pointer rounded-full px-3 text-sm font-semibold text-ink-700 hover:bg-surface"
            >
              No
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false)
                onDelete(item.id)
              }}
              className="min-h-11 cursor-pointer rounded-full bg-feedback-error px-4 text-sm font-semibold text-white hover:opacity-90"
            >
              Eliminar
            </button>
          </div>
        </div>
      )}

      {Boolean(errorMessage) && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-feedback-error">
          {getErrorMessage(errorMessage)}
        </p>
      )}
    </article>
  )
}
