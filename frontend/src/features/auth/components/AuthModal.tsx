import { useId, useState } from 'react'
import { Modal } from '../../../shared/components'
import { useRovingTabs } from '../../../shared/hooks/useRovingTabIndex'
import { LoginForm } from './LoginForm'
import { RegisterForm } from './RegisterForm'

export type AuthModalTab = 'login' | 'register'

const AUTH_TABS: readonly AuthModalTab[] = ['login', 'register']

export interface AuthModalProps {
  open: boolean
  onClose: () => void
  initialTab?: AuthModalTab
  onAuthenticated?: () => void
}

interface AuthModalBodyProps {
  initialTab: AuthModalTab
  onClose: () => void
  onAuthenticated?: () => void
}

function AuthModalBody({ initialTab, onClose, onAuthenticated }: AuthModalBodyProps) {
  const [activeTab, setActiveTab] = useState<AuthModalTab>(initialTab)
  const baseId = useId()
  const loginTabId = `${baseId}-tab-login`
  const registerTabId = `${baseId}-tab-register`
  const loginPanelId = `${baseId}-panel-login`
  const registerPanelId = `${baseId}-panel-register`

  const { setTabRef, handleTabKeyDown } = useRovingTabs(AUTH_TABS, activeTab, setActiveTab)

  function handleSuccess() {
    onAuthenticated?.()
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={activeTab === 'login' ? 'Inicia sesión en U-Trade' : 'Crea tu cuenta en U-Trade'}
      description="Ingresa en segundos para reservar en ventas estudiantiles del campus."
    >
      <div
        role="tablist"
        aria-label="Opciones de acceso"
        className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-300 bg-slate-100 p-1"
      >
        <button
          ref={setTabRef('login')}
          id={loginTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'login'}
          aria-controls={loginPanelId}
          tabIndex={activeTab === 'login' ? 0 : -1}
          onClick={() => setActiveTab('login')}
          onKeyDown={handleTabKeyDown}
          className={[
            'min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
            activeTab === 'login'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-700 hover:text-slate-950',
          ].join(' ')}
        >
          Iniciar sesión
        </button>
        <button
          ref={setTabRef('register')}
          id={registerTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'register'}
          aria-controls={registerPanelId}
          tabIndex={activeTab === 'register' ? 0 : -1}
          onClick={() => setActiveTab('register')}
          onKeyDown={handleTabKeyDown}
          className={[
            'min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
            activeTab === 'register'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-700 hover:text-slate-950',
          ].join(' ')}
        >
          Crear cuenta
        </button>
      </div>

      {activeTab === 'login' ? (
        <div
          id={loginPanelId}
          role="tabpanel"
          aria-labelledby={loginTabId}
          tabIndex={0}
          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          <LoginForm onSuccess={handleSuccess} onNavigateAway={onClose} />
        </div>
      ) : (
        <div
          id={registerPanelId}
          role="tabpanel"
          aria-labelledby={registerTabId}
          tabIndex={0}
          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          <RegisterForm onSuccess={handleSuccess} />
        </div>
      )}
    </Modal>
  )
}

export function AuthModal({
  open,
  onClose,
  initialTab = 'login',
  onAuthenticated,
}: AuthModalProps) {
  if (!open) {
    return null
  }

  return (
    <AuthModalBody
      key={initialTab}
      initialTab={initialTab}
      onClose={onClose}
      onAuthenticated={onAuthenticated}
    />
  )
}
