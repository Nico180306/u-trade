import { useEffect, useState } from 'react'
import { WalkingStudent } from '../shared/components/WalkingStudent'

type SplashPhase = 'playing' | 'leaving' | 'done'

// Debe coincidir con splash-walk en index.css (150 ms de espera + 1650 ms caminando).
const WAVE_START_MS = 1800
const PLAYING_MS = 2700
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
 * Solo al abrir la app en el Inicio por primera vez en la pestaña. Un enlace directo (una venta,
 * un perfil), una recarga o prefers-reduced-motion van directo al contenido.
 */
function shouldPlay(): boolean {
  if (hasPlayed || window.location.pathname !== '/') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  return !readSeen()
}

export function SplashOverlay() {
  const [phase, setPhase] = useState<SplashPhase>(() => (shouldPlay() ? 'playing' : 'done'))
  const [walkerPose, setWalkerPose] = useState<'walk' | 'wave'>('walk')

  useEffect(() => {
    if (phase !== 'playing') return
    const waveStart = window.setTimeout(() => setWalkerPose('wave'), WAVE_START_MS)
    return () => window.clearTimeout(waveStart)
  }, [phase])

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
      data-splash-overlay="true"
      aria-hidden="true"
      onPointerDown={() => setPhase('leaving')}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-canvas transition-opacity duration-300 ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="relative flex h-40 w-80 max-w-[calc(100vw-2rem)] items-center justify-center">
        <div className="absolute inset-0 flex items-end justify-center overflow-hidden">
          <p className="splash-text pb-5 font-display text-6xl font-semibold tracking-tight text-ink-900">U-Trade</p>
          <span className="splash-eraser absolute inset-y-0 -left-160 w-160 bg-linear-to-r from-canvas from-95% to-canvas/0" />
          <WalkingStudent pose={walkerPose} className="splash-walker absolute bottom-1 left-0 h-28 w-auto" />
        </div>
        <span className="splash-ring absolute h-36 w-36 rounded-[40px] bg-brand-100" />
        <img
          src="/logo.png"
          alt=""
          width={144}
          height={144}
          className="splash-logo relative h-36 w-36 [clip-path:inset(2px_round_32px)]"
        />
      </div>
    </div>
  )
}
