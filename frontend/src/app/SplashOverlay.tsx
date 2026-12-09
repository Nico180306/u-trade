import { useEffect, useState } from 'react'
import { WalkingStudent } from '../shared/components/WalkingStudent'

type SplashPhase = 'playing' | 'leaving' | 'done'

// Debe coincidir con el final de splash-walk en index.css (200 ms de espera + 3800 ms caminando).
const WAVE_START_MS = 4000
const PLAYING_MS = 5500
const LEAVING_MS = 300

// Una vez por carga de la app y en memoria: el proyecto no guarda nada en localStorage/sessionStorage.
let hasPlayed = false

function shouldPlay() {
  if (hasPlayed) return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function SplashOverlay() {
  const [phase, setPhase] = useState<SplashPhase>(() => (shouldPlay() ? 'playing' : 'done'))
  const [walkerPose, setWalkerPose] = useState<'walk' | 'wave'>('walk')

  useEffect(() => {
    const waveStart = window.setTimeout(() => setWalkerPose('wave'), WAVE_START_MS)
    return () => window.clearTimeout(waveStart)
  }, [])

  useEffect(() => {
    if (phase === 'done') return
    hasPlayed = true
    const nextPhase: SplashPhase = phase === 'playing' ? 'leaving' : 'done'
    const timer = window.setTimeout(
      () => setPhase(nextPhase),
      phase === 'playing' ? PLAYING_MS : LEAVING_MS,
    )
    return () => window.clearTimeout(timer)
  }, [phase])

  if (phase === 'done') return null

  return (
    <div
      aria-hidden="true"
      onPointerDown={() => setPhase('leaving')}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-canvas transition-opacity duration-300 ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="relative flex h-40 w-80 items-center justify-center">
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
