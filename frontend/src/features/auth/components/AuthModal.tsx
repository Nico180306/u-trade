import { useId, useState } from 'react'
import { Modal } from '../../../shared/components'
import { useRovingTabs } from '../../../shared/hooks/useRovingTabIndex'
import { AuthMascot } from './AuthMascot'
import { LoginForm } from './LoginForm'
import { RegisterForm } from './RegisterForm'
import { useAuthMascot } from './useAuthMascot'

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
  const { mascot, areaRef: formAreaRef, areaHandlers } = useAuthMascot()
  // Pestañas accesibles (v1.0.1): flechas, Inicio y Fin; tabindex móvil.
  const baseId = useId()
  const tabId = (tab: AuthModalTab) => `${baseId}-tab-${tab}`
  const panelId = (tab: AuthModalTab) => `${baseId}-panel-${tab}`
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
      <div className="flex justify-center">
        <AuthMascot mood={mascot.mood} lookX={mascot.lookX} />
      </div>

      <div
        role="tablist"
        aria-label="Opciones de acceso"
        className="relative mb-5 grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1"
      >
        <span
          aria-hidden="true"
          className={[
            'absolute inset-y-1 left-1 w-[calc(50%-6px)] rounded-lg bg-surface shadow-xs transition-transform duration-300 ease-out',
            activeTab === 'register' ? 'translate-x-[calc(100%+4px)]' : 'translate-x-0',
          ].join(' ')}
        />
        <button
          ref={setTabRef('login')}
          id={tabId('login')}
          type="button"
          role="tab"
          aria-selected={activeTab === 'login'}
          aria-controls={panelId('login')}
          tabIndex={activeTab === 'login' ? 0 : -1}
          onClick={() => setActiveTab('login')}
          onKeyDown={handleTabKeyDown}
          className={[
            'relative min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors',
            activeTab === 'login' ? 'text-ink-900' : 'text-ink-700 hover:text-ink-900',
          ].join(' ')}
        >
          Iniciar sesión
        </button>
        <button
          ref={setTabRef('register')}
          id={tabId('register')}
          type="button"
          role="tab"
          aria-selected={activeTab === 'register'}
          aria-controls={panelId('register')}
          tabIndex={activeTab === 'register' ? 0 : -1}
          onClick={() => setActiveTab('register')}
          onKeyDown={handleTabKeyDown}
          className={[
            'relative min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors',
            activeTab === 'register' ? 'text-ink-900' : 'text-ink-700 hover:text-ink-900',
          ].join(' ')}
        >
          Crear cuenta
        </button>
      </div>

      <div
        ref={formAreaRef}
        key={activeTab}
        id={panelId(activeTab)}
        role="tabpanel"
        aria-labelledby={tabId(activeTab)}
        tabIndex={0}
        className="auth-form-enter"
        {...areaHandlers}
      >
        {activeTab === 'login' ? (
          <LoginForm onSuccess={handleSuccess} onNavigateAway={onClose} />
        ) : (
          <RegisterForm onSuccess={handleSuccess} />
        )}
      </div>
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
