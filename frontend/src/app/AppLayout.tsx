import { useCallback, useMemo, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { AuthModal, type AuthModalTab } from '../features/auth/components/AuthModal'
import { useCurrentUser } from '../features/auth/hooks'
import { SuspensionBanner } from '../features/penalties/components'
import { Alert, Button, Skeleton } from '../shared/components'
import { useOnlineStatus } from '../shared/hooks/useOnlineStatus'
import { AuthModalContext } from './authModalContext'
import { MobileTabBar } from './MobileTabBar'

export function AppLayout() {
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login')

  const isOnline = useOnlineStatus()
  const { data: user, isPending } = useCurrentUser()

  const openAuthModal = useCallback((tab: AuthModalTab = 'login') => {
    setAuthModalTab(tab)
    setAuthModalOpen(true)
  }, [])

  const contextValue = useMemo(() => ({ openAuthModal }), [openAuthModal])

  const displayName = user?.full_name?.trim() || user?.email?.split('@')[0] || 'Mi perfil'

  return (
    <AuthModalContext.Provider value={contextValue}>
      <div className="min-h-screen bg-canvas text-ink-900">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
            <Link
              to="/"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 font-display text-lg font-semibold tracking-tight text-ink-900 sm:gap-2 sm:text-xl"
            >
              <img
                src="/logo.png"
                alt=""
                aria-hidden="true"
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 object-contain"
              />
              <span>U-Trade</span>
            </Link>

            <nav
              aria-label="Navegación principal"
              className="flex min-w-0 items-center gap-1 sm:gap-1.5"
            >
              <Link
                to="/bootstrap-check"
                className="hidden min-h-11 shrink-0 items-center rounded-xl px-2.5 text-xs font-semibold text-ink-700 transition-colors hover:bg-canvas hover:text-ink-900 sm:inline-flex"
              >
                Estado
              </Link>

              {isPending ? (
                <Skeleton className="h-11 w-24 rounded-xl" />
              ) : user ? (
                <div className="hidden items-center gap-1.5 sm:flex">
                  {user.is_seller && (
                    <NavLink
                      to="/seller/sales"
                      className={({ isActive }) =>
                        [
                          'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-sm font-semibold transition-colors',
                          isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-canvas hover:text-ink-900',
                        ].join(' ')
                      }
                    >
                      Mis ventas
                    </NavLink>
                  )}
                  <NavLink
                    to="/my-reservations"
                    className={({ isActive }) =>
                      [
                        'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold transition-colors sm:text-sm',
                        isActive
                          ? 'bg-brand-50 text-brand-700'
                          : 'text-ink-700 hover:bg-canvas hover:text-ink-900',
                      ].join(' ')
                    }
                  >
                    Mis pedidos
                  </NavLink>
                  <Link
                    to="/profile"
                    className="inline-flex min-h-11 max-w-[140px] items-center gap-2 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-brand-50"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-feedback-success" />
                    <span className="truncate">{displayName}</span>
                  </Link>
                </div>
              ) : (
                <Button size="md" onClick={() => openAuthModal('login')}>
                  Iniciar sesión
                </Button>
              )}
            </nav>
          </div>
        </header>

        <SuspensionBanner enabled={Boolean(user)} />

        {!isOnline && (
          <div className="mx-auto max-w-2xl px-4 pt-3">
            <Alert variant="warning">
              Sin conexión a internet. Algunas acciones requieren conexión con el servidor.
            </Alert>
          </div>
        )}

        <main className="mx-auto max-w-2xl px-4 pb-28 pt-6 sm:pb-6">
          <Outlet />
        </main>

        <MobileTabBar
          isAuthenticated={Boolean(user)}
          isSeller={Boolean(user?.is_seller)}
          onRequireAuth={openAuthModal}
        />

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialTab={authModalTab}
        />
      </div>
    </AuthModalContext.Provider>
  )
}
