import { useCallback, useMemo, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { AuthModal, type AuthModalTab } from '../features/auth/components/AuthModal'
import { useCurrentUser } from '../features/auth/hooks'
import { SuspensionBanner } from '../features/penalties/components'
import { Button, OfflineBanner, Skeleton } from '../shared/components'
import { useOnlineStatus } from '../shared/hooks/useOnlineStatus'
import { AuthModalContext } from './authModalContext'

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
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-xl focus:bg-slate-950 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-brand-700"
        >
          Saltar al contenido principal
        </a>

        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
            <Link
              to="/"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-1 text-base font-extrabold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:gap-2 sm:text-lg"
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
                className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:px-2.5"
              >
                Estado
              </Link>

              {isPending ? (
                <div role="status" aria-live="polite" aria-busy="true">
                  <span className="sr-only">Cargando estado de sesión</span>
                  <Skeleton className="h-11 w-24 rounded-xl" />
                </div>
              ) : user ? (
                <>
                  <NavLink
                    to="/my-reservations"
                    className={({ isActive }) =>
                      [
                        'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:text-sm',
                        isActive
                          ? 'bg-brand-50 text-brand-700'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950',
                      ].join(' ')
                    }
                  >
                    Mis pedidos
                  </NavLink>
                  <Link
                    to="/profile"
                    className="inline-flex min-h-11 max-w-[92px] items-center gap-1.5 rounded-xl border border-slate-500 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:max-w-[140px] sm:gap-2 sm:px-3 sm:text-sm"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full bg-emerald-600"
                    />
                    <span className="truncate">{displayName}</span>
                  </Link>
                </>
              ) : (
                <Button size="md" onClick={() => openAuthModal('login')}>
                  Iniciar sesión
                </Button>
              )}
            </nav>
          </div>
        </header>

        <SuspensionBanner enabled={Boolean(user) && isOnline} />

        <OfflineBanner hasAuthenticatedSession={Boolean(user)} />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-2xl px-4 py-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          <Outlet />
        </main>

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialTab={authModalTab}
        />
      </div>
    </AuthModalContext.Provider>
  )
}
