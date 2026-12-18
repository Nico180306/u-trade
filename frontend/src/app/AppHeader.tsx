import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useDeviceHasSignedIn } from '../features/auth/authDeviceHint'
import { useProfilePhoto } from '../features/auth/components/avatar/profilePhotoStore'
import { Skeleton } from '../shared/components'
import { Avatar } from '../shared/components/Avatar'
import { buttonClassName } from '../shared/components/buttonClassName'
import { Icon } from '../shared/components/Icon'
import { CircleHalf } from '../shared/components/icons'
import { useTheme } from '../shared/theme'
import { HeaderAction } from './HeaderAction'
import { StatusDot } from './StatusDot'

export interface AppHeaderProps {
  user:
    | {
        id?: string
        full_name?: string | null
        email: string
        avatar_url?: string | null
        is_seller: boolean
        is_staff?: boolean
      }
    | null
    | undefined
  isPending: boolean
  sellerPendingCount?: number
}

/** La sombra aparece solo cuando hay scroll; arriba del todo la barra se funde con el fondo. */
function useScrolledPastTop(threshold = 4): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > threshold)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [threshold])
  return scrolled
}

/** Pantallas que ya son el acceso: ahí el botón de la cabecera sería un segundo "Iniciar sesión". */
const AUTH_PATHS = new Set(['/login', '/register', '/forgot-password', '/reset-password'])

const DESKTOP_LINK =
  'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-sm font-semibold transition-colors'

export function AppHeader({ user, isPending, sellerPendingCount = 0 }: AppHeaderProps) {
  const scrolled = useScrolledPastTop()
  const { pathname } = useLocation()
  const hasSignedIn = useDeviceHasSignedIn()
  const { resolvedTheme, setPreference } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const themeToggleLabel = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
  // /profile sin sesión (user === null) ya muestra su tarjeta con acceso; con error se deja.
  const hideAuthButton = AUTH_PATHS.has(pathname) || (pathname === '/profile' && user === null)
  const primaryAuthTo = hasSignedIn ? '/login' : '/register'
  const primaryAuthLabel = hasSignedIn ? 'Iniciar sesión' : 'Crear cuenta'
  // Indicador técnico visible solo en desarrollo o para staff; /status sigue accesible por URL directa.
  const showStatusDot = import.meta.env.DEV || Boolean(user?.is_staff)
  const displayName = user?.full_name?.trim() || user?.email?.split('@')[0] || 'Mi perfil'
  // Misma foto que el perfil: lee user.avatar_url del backend y comparte la vista previa optimista.
  const profilePhoto = useProfilePhoto(user?.id, user?.avatar_url)

  const themeToggleButton = (
    <button
      type="button"
      onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
      aria-label={themeToggleLabel}
      title={themeToggleLabel}
      className="inline-flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-line/80 bg-surface/90 text-ink-700 transition-[background-color,border-color,color,transform] duration-150 hover:border-brand-500/40 hover:bg-brand-50 hover:text-brand-700 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <Icon
        icon={CircleHalf}
        size="md"
        weight="fill"
        className={[
          'transition-transform duration-200 motion-reduce:transition-none',
          isDark ? 'rotate-180' : '',
        ].join(' ')}
      />
    </button>
  )

  return (
    <header
      className={[
        'sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-[background-color,box-shadow] duration-200 motion-reduce:transition-none',
        scrolled
          ? 'bg-surface/85 shadow-[0_1px_12px_rgba(15,92,69,0.06)] dark:shadow-[0_1px_16px_rgba(0,0,0,0.45)]'
          : 'bg-canvas/80 shadow-none',
      ].join(' ')}
    >
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-3 sm:px-4">
        <Link
          to="/"
          aria-label="U-Trade, ir al inicio"
          className="-ml-1 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-1 transition duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500 motion-reduce:transition-none"
        >
          {/* Logo sin cambios: mismo archivo y proporción; solo cambia su contenedor. */}
          <img
            src="/logo.png"
            alt=""
            aria-hidden="true"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 object-contain"
          />
          <span className="font-display text-[17px] font-bold tracking-tight text-ink-900">U-Trade</span>
        </Link>

        <nav aria-label="Navegación principal" className="flex min-w-0 items-center gap-1.5">
          {showStatusDot && <StatusDot />}

          {/* Computadora: Favoritos también para invitados (se guardan en el dispositivo). */}
          <NavLink
            to="/favorites"
            className={({ isActive }) =>
              [
                // Oculto en el celular: ahí Favoritos vive en la barra inferior.
                DESKTOP_LINK.replace('inline-flex', 'hidden sm:inline-flex'),
                isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-canvas hover:text-ink-900',
              ].join(' ')
            }
          >
            Favoritos
          </NavLink>

          {isPending ? (
            <>
              {themeToggleButton}
              <Skeleton className="h-10 w-10 rounded-full sm:h-11 sm:w-24 sm:rounded-xl" />
            </>
          ) : user ? (
            <>
              {/* Computadora: enlaces de texto antes del selector rápido de tema y del avatar. */}
              <div className="hidden items-center gap-1.5 sm:flex">
                {user.is_seller && (
                  <NavLink
                    to="/seller/sales"
                    aria-label={
                      sellerPendingCount > 0
                        ? `Mis ventas, ${sellerPendingCount} ${sellerPendingCount === 1 ? 'reserva pendiente de entrega' : 'reservas pendientes de entrega'}`
                        : undefined
                    }
                    className={({ isActive }) =>
                      [DESKTOP_LINK, 'gap-1.5', isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-canvas hover:text-ink-900'].join(' ')
                    }
                  >
                    <span>Mis ventas</span>
                    {sellerPendingCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-700 px-1.5 text-[11px] leading-none font-bold text-white tabular-nums"
                      >
                        {sellerPendingCount > 9 ? '9+' : sellerPendingCount}
                      </span>
                    )}
                  </NavLink>
                )}
                <NavLink
                  to="/my-reservations"
                  className={({ isActive }) =>
                    [DESKTOP_LINK, isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-canvas hover:text-ink-900'].join(' ')
                  }
                >
                  Mis pedidos
                </NavLink>
              </div>

              {themeToggleButton}

              {/* Celular: solo el avatar (el resto vive en la barra inferior). */}
              <HeaderAction to="/profile" ariaLabel={`Ir a tu perfil, ${displayName}`} className="sm:hidden">
                <Avatar src={profilePhoto} name={displayName} size="xs" loading="eager" />
              </HeaderAction>

              {/* Computadora: píldora con avatar y nombre. */}
              <NavLink
                to="/profile"
                className={({ isActive }) =>
                  [
                    'hidden min-h-11 min-w-0 max-w-[160px] items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm font-semibold transition-colors sm:inline-flex',
                    isActive ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100' : 'bg-canvas text-ink-900 hover:bg-brand-50',
                  ].join(' ')
                }
              >
                <Avatar src={profilePhoto} name={displayName} size="xs" loading="eager" />
                <span className="truncate">{displayName}</span>
              </NavLink>
            </>
          ) : (
            <>
              {themeToggleButton}
              {!hideAuthButton && (
                <Link
                  to={primaryAuthTo}
                  className={buttonClassName({ size: 'md', className: 'shrink-0 whitespace-nowrap rounded-2xl' })}
                >
                  {primaryAuthLabel}
                </Link>
              )}
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
