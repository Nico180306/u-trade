import { useId } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useRovingTabs } from '../../../shared/hooks/useRovingTabIndex'

export type AuthMode = 'login' | 'register'

const AUTH_MODES: readonly AuthMode[] = ['login', 'register']

export interface AuthModeTabsProps {
  activeMode: AuthMode
}

/**
 * Selector segmentado superior para cambiar en 1 toque entre "Iniciar sesión" y "Crear cuenta"
 * en las rutas dedicadas (/login y /register), preservando location.state.
 */
export function AuthModeTabs({ activeMode }: AuthModeTabsProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const baseId = useId()

  function handleSelect(mode: AuthMode) {
    if (mode === activeMode) return
    navigate(mode === 'login' ? '/login' : '/register', {
      replace: true,
      state: location.state,
    })
  }

  const { setTabRef, handleTabKeyDown } = useRovingTabs(AUTH_MODES, activeMode, handleSelect)

  return (
    <div
      role="tablist"
      aria-label="Opciones de acceso"
      className="relative grid grid-cols-2 gap-1 rounded-2xl bg-line/60 p-1"
    >
      <span
        aria-hidden="true"
        className={[
          'pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl bg-surface shadow-soft ring-1 ring-brand-700/15 transition-transform duration-200 ease-out motion-reduce:transition-none',
          activeMode === 'register' ? 'translate-x-full' : 'translate-x-0',
        ].join(' ')}
      />
      <button
        ref={setTabRef('login')}
        id={`${baseId}-login`}
        type="button"
        role="tab"
        aria-selected={activeMode === 'login'}
        tabIndex={activeMode === 'login' ? 0 : -1}
        onClick={() => handleSelect('login')}
        onKeyDown={handleTabKeyDown}
        className={[
          'relative z-10 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-3 text-sm transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-700',
          activeMode === 'login' ? 'font-bold text-brand-700' : 'font-medium text-ink-700 hover:text-ink-900',
        ].join(' ')}
      >
        Iniciar sesión
      </button>
      <button
        ref={setTabRef('register')}
        id={`${baseId}-register`}
        type="button"
        role="tab"
        aria-selected={activeMode === 'register'}
        tabIndex={activeMode === 'register' ? 0 : -1}
        onClick={() => handleSelect('register')}
        onKeyDown={handleTabKeyDown}
        className={[
          'relative z-10 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-3 text-sm transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-700',
          activeMode === 'register' ? 'font-bold text-brand-700' : 'font-medium text-ink-700 hover:text-ink-900',
        ].join(' ')}
      >
        Crear cuenta
      </button>
    </div>
  )
}
