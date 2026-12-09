import { useCallback, useMemo, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { AuthModal, type AuthModalTab } from '../features/auth/components/AuthModal'
import { useCurrentUser } from '../features/auth/hooks'
import { SuspensionBanner } from '../features/penalties/components'
import { OfflineBanner } from '../shared/components'
import { useOnlineStatus } from '../shared/hooks/useOnlineStatus'
import { AppHeader } from './AppHeader'
import { AuthModalContext } from './authModalContext'
import { BottomNav } from './BottomNav'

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

  return (
    <AuthModalContext.Provider value={contextValue}>
      <div className="min-h-dvh bg-canvas text-ink-900">
        <AppHeader user={user} isPending={isPending} onRequireAuth={openAuthModal} />

        <SuspensionBanner enabled={Boolean(user) && isOnline} />

        <OfflineBanner hasAuthenticatedSession={Boolean(user)} />

        <main className="mx-auto max-w-2xl px-4 pt-4 pb-[calc(4rem+env(safe-area-inset-bottom)+1.5rem)] sm:pb-6">
          <Outlet />
        </main>

        <BottomNav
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
