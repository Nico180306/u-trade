import { OverflowMenu, type OverflowMenuItem } from '../../../../shared/components/OverflowMenu'
import { CopyIcon, EyeIcon, XCircleIcon } from '../../../../shared/components/icons'

export interface SaleActionsMenuProps {
  saleId: string
  saleTitle: string
  /** "Ver como cliente" solo existe para ventas publicadas (ruta pública /sales/:id). */
  isPublished: boolean
  onDuplicate: () => void
  duplicating: boolean
  disabled?: boolean
  /** Si se pasa, agrega "Cancelar venta" en rojo (la confirmación la abre quien llama). */
  onCancel?: () => void
}

/** Menú de tres puntos con las acciones secundarias de una venta. */
export function SaleActionsMenu({
  saleId,
  saleTitle,
  isPublished,
  onDuplicate,
  duplicating,
  disabled = false,
  onCancel,
}: SaleActionsMenuProps) {
  const items: OverflowMenuItem[] = [
    {
      key: 'duplicate',
      label: duplicating ? 'Duplicando…' : 'Duplicar venta',
      icon: CopyIcon,
      disabled: disabled || duplicating,
      onSelect: onDuplicate,
    },
  ]
  if (isPublished) {
    items.push({
      key: 'preview',
      label: 'Ver como comprador',
      icon: EyeIcon,
      to: `/sales/${saleId}?preview=buyer`,
    })
  }
  if (onCancel) {
    items.push({ key: 'cancel', label: 'Cancelar venta', icon: XCircleIcon, tone: 'danger', disabled, onSelect: onCancel })
  }

  return <OverflowMenu label={`Más acciones de ${saleTitle}`} items={items} />
}
