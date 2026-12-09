import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../../shared/components'
import { AuthMascot, type AuthMascotMood } from './AuthMascot'
import { LoginForm } from './LoginForm'
import { RegisterForm } from './RegisterForm'

export type AuthModalTab = 'login' | 'register'

interface MascotState {
  mood: AuthMascotMood
  lookX: number
}

const IDLE_MASCOT: MascotState = { mood: 'idle', lookX: 0 }
const CARET_SPAN_CHARS = 28
const GREETING_MS = 1600

function readMascotState(area: HTMLElement): MascotState {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !area.contains(active)) return IDLE_MASCOT

  const passwordField =
    active instanceof HTMLInputElement && active.name.includes('password')
      ? active
      : active.closest('div.relative')?.querySelector<HTMLInputElement>('input[name*="password"]')

  if (passwordField) {
    return { mood: passwordField.type === 'password' ? 'covering' : 'peeking', lookX: 0 }
  }

  if (!(active instanceof HTMLInputElement) || active.type === 'checkbox') {
    return { mood: 'watching', lookX: 0 }
  }

  const caret = active.selectionStart ?? active.value.length
  const lookX = Math.min(caret / CARET_SPAN_CHARS, 1) * 2 - 1
  return { mood: active.getAttribute('aria-invalid') === 'true' ? 'worried' : 'watching', lookX }
}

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
  const [mascot, setMascot] = useState<MascotState>({ mood: 'waving', lookX: 0 })
  const formAreaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMascot((current) => (current.mood === 'waving' ? IDLE_MASCOT : current))
    }, GREETING_MS)
    return () => window.clearTimeout(timer)
  }, [])

  // Se lee en el siguiente frame: el botón del ojo cambia el type del input después del click y el foco se mueve tras el blur.
  function syncMascot() {
    requestAnimationFrame(() => {
      if (formAreaRef.current) setMascot(readMascotState(formAreaRef.current))
    })
  }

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
          type="button"
          role="tab"
          aria-selected={activeTab === 'login'}
          onClick={() => setActiveTab('login')}
          className={[
            'relative min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors',
            activeTab === 'login' ? 'text-ink-900' : 'text-ink-700 hover:text-ink-900',
          ].join(' ')}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'register'}
          onClick={() => setActiveTab('register')}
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
        className="auth-form-enter"
        onFocusCapture={syncMascot}
        onBlurCapture={syncMascot}
        onInputCapture={syncMascot}
        onClickCapture={syncMascot}
        onKeyUpCapture={syncMascot}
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
