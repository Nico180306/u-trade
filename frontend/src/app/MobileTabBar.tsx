import type { ComponentType, SVGProps } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { AuthModalTab } from '../features/auth/components/AuthModal'
import { useMyReservations } from '../features/reservations/api'
import { HomeIcon, ShoppingBagIcon, StoreIcon, UserIcon } from '../shared/components/icons'

interface MobileTabBarProps {
  isAuthenticated: boolean
  isSeller: boolean
  onRequireAuth: (tab?: AuthModalTab) => void
}

interface TabDefinition {
  label: string
  to: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  requiresAuth: boolean
  isActive: (pathname: string) => boolean
  badge?: number
}

// El detalle de una venta ya tiene su propia barra fija para reservar; ahí la barra de pestañas estorbaría.
const HIDDEN_ON_PREFIXES = ['/sales/']

export function MobileTabBar({ isAuthenticated, isSeller, onRequireAuth }: MobileTabBarProps) {
  const { pathname } = useLocation()
  const reservationsQuery = useMyReservations(isAuthenticated)
  const activeReservations =
    reservationsQuery.data?.results.filter((reservation) => reservation.status === 'CONFIRMED').length ?? 0

  if (HIDDEN_ON_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null

  const tabs: TabDefinition[] = [
    {
      label: 'Inicio',
      to: '/',
      icon: HomeIcon,
      requiresAuth: false,
      isActive: (path) => path === '/' || path.startsWith('/sellers/'),
    },
    {
      label: 'Mis pedidos',
      to: '/my-reservations',
      icon: ShoppingBagIcon,
      requiresAuth: true,
      isActive: (path) => path.startsWith('/my-reservations'),
      badge: activeReservations,
    },
    {
      label: 'Vender',
      to: isSeller ? '/seller/sales' : '/become-seller',
      icon: StoreIcon,
      requiresAuth: true,
      isActive: (path) => path.startsWith('/seller') || path.startsWith('/become-seller'),
    },
    {
      label: 'Perfil',
      to: '/profile',
      icon: UserIcon,
      requiresAuth: true,
      isActive: (path) => path.startsWith('/profile'),
    },
  ]

  return (
    <nav
      aria-label="Navegación inferior"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <ul className="grid grid-cols-4">
        {tabs.map((tab) => {
          const active = tab.isActive(pathname)
          const content = (
            <>
              <span className="relative">
                <tab.icon className={['h-6 w-6', active ? 'stroke-[2.4]' : ''].join(' ')} />
                {Boolean(tab.badge) && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-spark px-1 text-[11px] font-bold text-ink-900">
                    {tab.badge}
                    <span className="sr-only"> reservas activas</span>
                  </span>
                )}
              </span>
              <span className={['text-[11px]', active ? 'font-semibold' : 'font-medium'].join(' ')}>
                {tab.label}
              </span>
            </>
          )
          const itemClass = [
            'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 transition-colors',
            active ? 'text-brand-700' : 'text-ink-500 hover:text-ink-900',
          ].join(' ')

          return (
            <li key={tab.label}>
              {tab.requiresAuth && !isAuthenticated ? (
                <button type="button" onClick={() => onRequireAuth('login')} className={`${itemClass} cursor-pointer`}>
                  {content}
                </button>
              ) : (
                <Link to={tab.to} aria-current={active ? 'page' : undefined} className={itemClass}>
                  {content}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
