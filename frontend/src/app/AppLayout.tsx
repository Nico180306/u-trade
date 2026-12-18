import { useCallback, useMemo, useState } from 'react'
import { Outlet, ScrollRestoration, useNavigate } from 'react-router-dom'
import { getDefaultAuthMode } from '../features/auth/authDeviceHint'
import { AuthModal, type AuthModalTab } from '../features/auth/components/AuthModal'
import { useCurrentUser } from '../features/auth/hooks'
import { SuspensionBanner } from '../features/penalties/components'
import { useSellerNewReservationAlerts } from '../features/seller-sales/useSellerPendingReservations'
import { OfflineBanner } from '../shared/components'
import { AppToaster } from '../shared/components/AppToaster'
import { FixedLayerProvider, FixedLayerTarget } from '../shared/components/FixedLayer'
import { MotionProvider } from '../shared/components/MotionProvider'
import { PageTransition } from '../shared/components/PageTransition'
import { useOnlineStatus } from '../shared/hooks/useOnlineStatus'
import { useRouteAnnouncer } from '../shared/hooks/useRouteAnnouncer'
import { AppHeader } from './AppHeader'
import { AuthModalContext } from './authModalContext'
import { BottomNav } from './BottomNav'
import { TopProgressBar } from './TopProgressBar'

export function AppLayout() {
  const navigate = useNavigate()
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>(() => getDefaultAuthMode())

  const isOnline = useOnlineStatus()
  // Al cambiar de pantalla: foco en #main-content y título anunciado (región viva de abajo).
  const routeAnnouncement = useRouteAnnouncer()
  const { data: user, isPending } = useCurrentUser()
  const sellerPending = useSellerNewReservationAlerts(user?.id, Boolean(user?.is_seller))

  const openAuthModal = useCallback((tab?: AuthModalTab) => {
    setAuthModalTab(tab ?? getDefaultAuthMode())
    setAuthModalOpen(true)
  }, [])

  const contextValue = useMemo(() => ({ openAuthModal }), [openAuthModal])

  return (
    <AuthModalContext.Provider value={contextValue}>
      <MotionProvider>
      <FixedLayerProvider>
      <div className="min-h-dvh bg-canvas text-ink-900">
        {/* Accesibilidad (v1.0.1): saltar la cabecera con el teclado. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-xl focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Saltar al contenido principal
        </a>

        {/* Recargas en segundo plano y guardados: barra fina sobre la cabecera. */}
        <TopProgressBar />

        <AppHeader
          user={user}
          isPending={isPending}
          sellerPendingCount={sellerPending.totalPendingCount}
        />

        <SuspensionBanner enabled={Boolean(user) && isOnline} />

        <OfflineBanner hasAuthenticatedSession={Boolean(user)} />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-2xl px-4 pt-4 pb-[calc(4rem+env(safe-area-inset-bottom)+1.5rem)] sm:pb-6"
        >
          <PageTransition>
            <Outlet />
          </PageTransition>
          {/* Barras fijas de las páginas: fuera del contenedor animado (ver FixedLayer). */}
          <FixedLayerTarget />
        </main>

        <BottomNav
          isAuthenticated={Boolean(user)}
          isSeller={Boolean(user?.is_seller)}
          sellerPendingCount={sellerPending.totalPendingCount}
          onRequireAuth={openAuthModal}
        />

        {/* Nueva entrada = arriba; volver = misma posición. La clave es la entrada del historial. */}
        <ScrollRestoration getKey={(location) => location.key} />

        {/* Anuncio del cambio de pantalla para lectores de pantalla (vacío en la carga inicial). */}
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {routeAnnouncement}
        </p>

        {/* Avisos (sonner): uno solo para toda la app, fuera del contenido animado. */}
        <AppToaster />

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialTab={authModalTab}
          onAuthenticated={(context) => {
            if (context?.mode === 'register' && context.user && !context.user.is_email_verified) {
              navigate('/verify-email', { state: { from: window.location.pathname } })
            }
          }}
        />
      </div>
      </FixedLayerProvider>
      </MotionProvider>
    </AuthModalContext.Provider>
  )
}
