import { useEffect, useState } from 'react'

type SplashPhase = 'playing' | 'leaving' | 'done'

// Total ≤ 1,2 s: 900 ms visible + 300 ms de fundido (coincide con .splash-* en index.css).
const PLAYING_MS = 900
const LEAVING_MS = 300

// Una vez por sesión del navegador. Es solo una bandera de interfaz (nunca sesión ni tokens).
const SPLASH_SEEN_KEY = 'utrade:splash-seen'

let hasPlayed = false

function readSeen(): boolean {
  try {
    return window.sessionStorage.getItem(SPLASH_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function markSeen() {
  hasPlayed = true
  try {
    window.sessionStorage.setItem(SPLASH_SEEN_KEY, '1')
  } catch {
    // Sin almacenamiento (modo privado): basta con la bandera en memoria.
  }
}

/**
 * Solo al abrir la app en el Inicio. Un enlace directo (una venta, un perfil) va directo al
 * contenido; con reduce-motion no se muestra. No espera datos: la carga la cubren los skeletons.
 */
function shouldPlay(): boolean {
  if (hasPlayed || window.location.pathname !== '/') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  return !readSeen()
}

export function SplashOverlay() {
  const [phase, setPhase] = useState<SplashPhase>(() => (shouldPlay() ? 'playing' : 'done'))

  useEffect(() => {
    if (phase === 'done') return
    markSeen()
    const nextPhase: SplashPhase = phase === 'playing' ? 'leaving' : 'done'
    const timer = window.setTimeout(() => setPhase(nextPhase), phase === 'playing' ? PLAYING_MS : LEAVING_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  if (phase === 'done') return null

  return (
    <div
      aria-hidden="true"
      onPointerDown={() => setPhase('leaving')}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-canvas transition-opacity duration-300 ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="relative flex h-36 w-36 items-center justify-center">
        <span className="splash-ring absolute h-36 w-36 rounded-[40px] bg-brand-100" />
        <img
          src="/logo.png"
          alt=""
          width={144}
          height={144}
          className="splash-logo relative h-36 w-36 [clip-path:inset(2px_round_32px)]"
        />
      </div>
      <p className="splash-wordmark mt-5 font-display text-4xl font-semibold tracking-tight text-ink-900">U-Trade</p>
    </div>
  )
}
