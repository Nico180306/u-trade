import { Link } from 'react-router-dom'
import { RotateCcwIcon } from '../../../shared/components/icons'

export interface OrderActionsProps {
  saleId: string
  /** La venta sigue abierta: se ofrece volver a reservar (el stock se confirma en la página de la venta). */
  canRebook: boolean
}

const PRIMARY =
  'flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-solid text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]'
const GHOST =
  'flex h-12 w-full items-center justify-center rounded-2xl text-[15px] font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98]'

/** Qué hacer después de un pedido que no se completó. Al final del contenido, no fijo. */
export function OrderActions({ saleId, canRebook }: OrderActionsProps) {
  return (
    <div className="flex flex-col gap-1 pt-2">
      {canRebook && (
        <Link to={`/sales/${saleId}`} className={PRIMARY}>
          <RotateCcwIcon className="h-5 w-5" />
          Volver a reservar
        </Link>
      )}
      <Link to="/" className={canRebook ? GHOST : PRIMARY}>
        Explorar otras ventas
      </Link>
    </div>
  )
}
