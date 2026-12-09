import { useState } from 'react'
import { Alert, Badge, Button } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatUSD } from '../../../shared/utils/format'
import type { SaleItem } from '../api'
import { getItemStockMeta } from '../constants'

export interface SaleItemCardProps {
  item: SaleItem
  editable: boolean
  stockAdjustable: boolean
  isPublished: boolean
  isAdjustingStock: boolean
  adjustingDelta?: number | null
  adjustError?: unknown
  isDeleting: boolean
  deleteError?: unknown
  onAdjustStock: (itemId: string, delta: number) => void
  onEdit: (item: SaleItem) => void
  onDelete: (itemId: string) => void
}

const DELTA_OPTIONS = [-1, 1, 5] as const

export function SaleItemCard({
  item,
  editable,
  stockAdjustable,
  isPublished,
  isAdjustingStock,
  adjustingDelta,
  adjustError,
  isDeleting,
  deleteError,
  onAdjustStock,
  onEdit,
  onDelete,
}: SaleItemCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const stockMeta = getItemStockMeta(item.available_stock)

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="h-18 w-18 shrink-0 overflow-hidden rounded-xl border border-line bg-canvas">
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={item.name}
              className="h-full w-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="grid h-full w-full place-items-center px-1 text-center text-[11px] font-medium text-ink-500">
              Sin foto
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-base font-bold leading-snug text-ink-900">{item.name}</h3>
            <span className="text-sm font-extrabold text-brand-900">
              {formatUSD(item.unit_price)}
            </span>
          </div>

          {item.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-700">
              {item.description}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant={stockMeta.badgeVariant}>{stockMeta.label}</Badge>
            {!item.is_active && <Badge variant="neutral">Oculto</Badge>}
            <span className="text-xs text-ink-500">
              Inicial: {item.initial_stock} · Máx. {item.max_per_buyer}/persona
            </span>
          </div>
        </div>
      </div>

      {stockAdjustable && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink-900">Ajustar stock publicado</p>
              <p className="text-[11px] text-ink-500">
                No se reemplaza el total inicial; el delta protege reservas activas.
              </p>
            </div>

            <div className="flex items-center gap-2" aria-label={`Ajustar stock de ${item.name}`}>
              {DELTA_OPTIONS.map((delta) => {
                const cannotDecrement =
                  delta < 0 && (item.available_stock + delta < 0 || item.initial_stock + delta < 1)
                const isThisDeltaLoading = isAdjustingStock && adjustingDelta === delta
                return (
                  <button
                    key={delta}
                    type="button"
                    disabled={isAdjustingStock || cannotDecrement}
                    aria-label={
                      delta < 0
                        ? `Restar ${Math.abs(delta)} unidad`
                        : `Sumar ${delta} ${delta === 1 ? 'unidad' : 'unidades'}`
                    }
                    onClick={() => onAdjustStock(item.id, delta)}
                    className={[
                      'inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-ink-500 bg-surface px-3 text-sm font-bold text-ink-900 transition-colors',
                      'hover:bg-canvas active:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45',
                    ].join(' ')}
                  >
                    {isThisDeltaLoading ? '…' : delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
                  </button>
                )
              })}
            </div>
          </div>

          {Boolean(adjustError) && (
            <Alert variant="error" className="mt-2 text-xs">
              {getErrorMessage(adjustError)}
            </Alert>
          )}
        </div>
      )}

      {editable && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
          {!confirmingDelete ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onEdit(item)}
                disabled={isDeleting}
              >
                {isPublished ? 'Editar datos' : 'Editar producto'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setConfirmingDelete(true)}
                disabled={isDeleting}
                className="text-feedback-error hover:bg-feedback-error-bg"
              >
                Eliminar
              </Button>
            </>
          ) : (
            <div className="flex w-full flex-col gap-2 rounded-xl border border-rose-200 bg-feedback-error-bg p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-feedback-error">
                ¿Eliminar este producto de la venta?
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={isDeleting}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  loading={isDeleting}
                  onClick={() => onDelete(item.id)}
                >
                  Confirmar
                </Button>
              </div>
            </div>
          )}

          {Boolean(deleteError) && (
            <Alert variant="error" className="w-full text-xs">
              {getErrorMessage(deleteError)}
            </Alert>
          )}
        </div>
      )}
    </article>
  )
}
