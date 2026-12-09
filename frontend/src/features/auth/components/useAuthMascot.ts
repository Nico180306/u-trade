import { useCallback, useEffect, useRef, useState } from 'react'
import type { AuthMascotMood } from './AuthMascot'

export interface MascotState {
  mood: AuthMascotMood
  lookX: number
}

const IDLE_MASCOT: MascotState = { mood: 'idle', lookX: 0 }
const CARET_SPAN_CHARS = 28
const GREETING_MS = 1600

/**
 * Qué hace la mascota según el campo enfocado dentro de `area`:
 * contraseña oculta → se tapa los ojos; contraseña visible → espía; campo con error → preocupada;
 * otro campo → mira hacia donde va el cursor.
 */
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

/** Mascota de login/registro reutilizable: saluda al aparecer y reacciona a los campos del área. */
export function useAuthMascot() {
  const [mascot, setMascot] = useState<MascotState>({ mood: 'waving', lookX: 0 })
  const areaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMascot((current) => (current.mood === 'waving' ? IDLE_MASCOT : current))
    }, GREETING_MS)
    return () => window.clearTimeout(timer)
  }, [])

  // Se lee en el siguiente frame: el botón del ojo cambia el type del input después del click y el foco se mueve tras el blur.
  const syncMascot = useCallback(() => {
    requestAnimationFrame(() => {
      if (areaRef.current) setMascot(readMascotState(areaRef.current))
    })
  }, [])

  const areaHandlers = {
    onFocusCapture: syncMascot,
    onBlurCapture: syncMascot,
    onInputCapture: syncMascot,
    onClickCapture: syncMascot,
    onKeyUpCapture: syncMascot,
  }

  return { mascot, areaRef, areaHandlers }
}
