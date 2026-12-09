import type { ComponentType, MouseEvent, SVGProps } from 'react'
import { useLocation } from 'react-router-dom'
import type { AuthModalTab } from '../features/auth/components/AuthModal'
import { useMyReservations } from '../features/reservations/api'
import { CountBadge } from '../shared/components/CountBadge'
import { HomeIcon, ShoppingBagIcon, UserIcon } from '../shared/components/icons'
import { useKeyboardOpen } from '../shared/hooks/useKeyboardOpen'
import { NavIndicator } from './NavIndicator'
import { NavItem } from './NavItem'
import { SellButton } from './SellButton'

interface BottomNavProps {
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

function tapFeedback() {
  navigator.vibrate?.(10)
}

export function BottomNav({ isAuthenticated, isSeller, onRequireAuth }: BottomNavProps) {
  const { pathname } = useLocation()
  const keyboardOpen = useKeyboardOpen()
  const reservationsQuery = useMyReservations(isAuthenticated)
  const activeReservations =
    reservationsQuery.data?.results.filter((reservation) => reservation.status === 'CONFIRMED').length ?? 0

  if (HIDDEN_ON_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null

  const sellTo = isSeller ? '/seller/sales' : '/become-seller'
  const sellActive = pathname.startsWith('/seller') || pathname.startsWith('/become-seller')

  const sideTabs: TabDefinition[] = [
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
  ]
  const profileTab: TabDefinition = {
    label: 'Perfil',
    to: '/profile',
    icon: UserIcon,
    requiresAuth: true,
    isActive: (path) => path.startsWith('/profile'),
  }

  // Orden visual de las columnas: Inicio, Mis pedidos, Vender, Perfil.
  const activeIndex = [
    sideTabs[0].isActive(pathname),
    sideTabs[1].isActive(pathname),
    sellActive,
    profileTab.isActive(pathname),
  ].indexOf(true)

  // Tocar la pestaña en la que ya estás (misma ruta exacta) sube al inicio de la pantalla.
  function handleNavigate(to: string) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      tapFeedback()
      if (pathname === to) {
        event.preventDefault()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }
  }

  function requireAuth() {
    tapFeedback()
    onRequireAuth('login')
  }

  function renderTab(tab: TabDefinition) {
    const needsLogin = tab.requiresAuth && !isAuthenticated
    return (
      <li key={tab.label}>
        <NavItem
          label={tab.label}
          to={tab.to}
          icon={tab.icon}
          active={tab.isActive(pathname)}
          onRequireAuth={needsLogin ? requireAuth : undefined}
          onNavigate={handleNavigate(tab.to)}
          badge={
            tab.badge ? <CountBadge count={tab.badge} srLabel="pedidos activos" className="-top-1 -right-1.5" /> : undefined
          }
        />
      </li>
    )
  }

  return (
    <nav
      aria-label="Navegación inferior"
      aria-hidden={keyboardOpen || undefined}
      inert={keyboardOpen}
      className={[
        'fixed inset-x-0 bottom-0 z-40 rounded-t-3xl bg-surface/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden',
        'shadow-[0_-4px_24px_rgba(15,92,69,0.08)] transition-transform duration-200 ease-out',
        keyboardOpen ? 'translate-y-full' : 'translate-y-0',
      ].join(' ')}
    >
      <div className="relative">
        <NavIndicator activeIndex={activeIndex} columns={4} />
        <ul className="relative grid grid-cols-4">
        {sideTabs.map(renderTab)}
        <li>
          <SellButton
            to={sellTo}
            active={sellActive}
            onRequireAuth={isAuthenticated ? undefined : requireAuth}
            onNavigate={handleNavigate(sellTo)}
          />
        </li>
        {renderTab(profileTab)}
        </ul>
      </div>
    </nav>
  )
}
