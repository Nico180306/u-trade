import type { ComponentType, ReactNode, SVGProps } from 'react'
import { Link } from 'react-router-dom'
import { AnimatedNumber } from '../../../../shared/components/AnimatedNumber'
import { ShieldCheckIcon, ShoppingBagIcon, StoreIcon } from '../../../../shared/components/icons'

export interface StatusSummaryProps {
  /** null mientras cargan los strikes. */
  strikes: number | null
  strikeThreshold: number
  activeOrders: number | null
  isSeller: boolean
  onOpenStrikes: () => void
}

interface TileProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  iconClass: string
  value: ReactNode
  label: string
}

const TILE =
  'flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl bg-surface p-3 text-center shadow-soft transition duration-150 active:scale-[0.98]'

function TileContent({ icon: Icon, iconClass, value, label }: TileProps) {
  return (
    <>
      <span className={`flex h-8 w-8 items-center justify-center rounded-full ${iconClass}`}>
        <Icon aria-hidden="true" className="h-4 w-4" />
      </span>
      <span className="text-xl leading-tight font-bold text-ink-900 tabular-nums">{value}</span>
      <span className="text-xs leading-tight text-ink-500">{label}</span>
    </>
  )
}

/** Tres datos clave de un vistazo; cada uno lleva a su sección. */
export function StatusSummary({ strikes, strikeThreshold, activeOrders, isSeller, onOpenStrikes }: StatusSummaryProps) {
  // 0 strikes: verde · 1 (o menos que el umbral): ámbar · en el umbral: rojo suave.
  const strikeTone =
    strikes === null || strikes === 0
      ? 'bg-brand-50 text-brand-700'
      : strikes >= strikeThreshold
        ? 'bg-feedback-error-bg text-feedback-error'
        : 'bg-accent-100 text-accent-800'

  return (
    <div className="grid grid-cols-3 gap-2">
      <button type="button" onClick={onOpenStrikes} className={TILE}>
        <TileContent
          icon={ShieldCheckIcon}
          iconClass={strikeTone}
          value={strikes === null ? '–' : <AnimatedNumber value={strikes} />}
          label={strikes === 1 ? 'strike' : 'strikes'}
        />
      </button>
      <Link to="/my-reservations" className={TILE}>
        <TileContent
          icon={ShoppingBagIcon}
          iconClass="bg-brand-50 text-brand-700"
          value={activeOrders === null ? '–' : <AnimatedNumber value={activeOrders} />}
          label={activeOrders === 1 ? 'pedido activo' : 'pedidos activos'}
        />
      </Link>
      <Link to={isSeller ? '/seller/sales' : '/become-seller'} className={TILE}>
        <TileContent
          icon={StoreIcon}
          iconClass={isSeller ? 'bg-brand-50 text-brand-700' : 'bg-canvas text-ink-700'}
          value={isSeller ? 'Activo' : 'No'}
          label={isSeller ? 'vendedor' : 'vendes aún'}
        />
      </Link>
    </div>
  )
}
