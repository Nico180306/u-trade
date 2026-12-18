import type { MouseEvent, ReactNode } from 'react'
import { StoreIcon } from '../shared/components/icons'
import { NavItem } from './NavItem'

export interface SellButtonProps {
  to: string
  active: boolean
  badge?: ReactNode
  ariaLabel?: string
  onRequireAuth?: () => void
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void
}

/**
 * "Vender" es una pestaña más: sin círculo fijo sobresaliendo. Cuando se elige, la píldora verde
 * compartida se desliza hasta aquí y rebota igual que en Inicio, Mis pedidos y Perfil.
 */
export function SellButton({ to, active, badge, ariaLabel, onRequireAuth, onNavigate }: SellButtonProps) {
  return (
    <NavItem
      label="Vender"
      to={to}
      icon={StoreIcon}
      active={active}
      badge={badge}
      ariaLabel={ariaLabel}
      onRequireAuth={onRequireAuth}
      onNavigate={onNavigate}
    />
  )
}
