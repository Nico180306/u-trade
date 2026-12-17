import { AnimatedNumber } from '../../../shared/components/AnimatedNumber'
import { firstName, greetingForHour } from '../homeFeature'

export interface GreetingCounts {
  active: number
  upcoming: number
}

export interface GreetingHeaderProps {
  /** `null` = sin sesión ("Te damos la bienvenida"). */
  fullName: string | null
  counts: GreetingCounts | null
  isLoading: boolean
  nowMs: number
}

/** "BUENOS DÍAS / BUENAS TARDES / BUENAS NOCHES" según la hora de Ecuador. */
export function TimeGreeting({ nowMs, className = '' }: { nowMs: number; className?: string }) {
  return (
    <p className={`flex items-center gap-2 text-[11px] leading-none font-bold tracking-[0.12em] text-brand-800 uppercase ${className}`}>
      <span aria-hidden="true" className="h-px w-5 bg-brand-800" />
      {greetingForHour(nowMs)}
    </p>
  )
}

/** "nicolás" → "Nicolás". */
function capitalize(word: string): string {
  return word ? word.charAt(0).toLocaleUpperCase('es') + word.slice(1).toLocaleLowerCase('es') : ''
}

/** Curva de la sonrisa del logo, como subrayado (48 × 6, menta al 60 %). Decorativa. */
function SmileUnderline() {
  return (
    <svg aria-hidden="true" width="48" height="6" viewBox="0 0 48 6" className="mt-2 text-brand-mint/60">
      <path d="M2 1.5C14 6 34 6 46 1.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  )
}

function ContextLine({ counts }: { counts: GreetingCounts }) {
  const number = (value: number) => <AnimatedNumber value={value} className="font-semibold text-brand-800" />

  if (counts.active > 0) {
    return (
      <>
        Hoy hay {number(counts.active)} {counts.active === 1 ? 'venta' : 'ventas'} en tu campus.
      </>
    )
  }
  if (counts.upcoming > 0) {
    return (
      <>
        Hoy {counts.upcoming === 1 ? 'empieza' : 'empiezan'} {number(counts.upcoming)}{' '}
        {counts.upcoming === 1 ? 'venta' : 'ventas'} en tu campus.
      </>
    )
  }
  return <>Hoy el campus está tranquilo.</>
}

/**
 * Saludo solo tipográfico. Contraste sobre canvas: ink-900 ≈ 14:1, brand-800 ≈ 8:1, ink-500 ≈ 4.6:1.
 * Nunca muestra el correo: si no hay nombre, dice "Hola".
 */
export function GreetingHeader({ fullName, counts, isLoading, nowMs }: GreetingHeaderProps) {
  const name = fullName === null ? null : capitalize(firstName(fullName))

  return (
    <header>
      {/* Entrada escalonada 60 ms: eyebrow, titular y frase. */}
      <TimeGreeting nowMs={nowMs} className="greeting-enter" />
      <h1
        style={{ animationDelay: '60ms' }}
        // Con nombre, una línea (truncate para nombres largos); el saludo de invitado puede usar dos.
        className={`greeting-enter mt-2 ${name === null ? 'text-balance' : 'truncate'} font-display text-[30px] leading-[1.1] font-bold tracking-[-0.02em] text-ink-900`}
      >
        {name === null ? (
          'Te damos la bienvenida'
        ) : name ? (
          <>
            Hola, <span className="text-brand-800">{name}</span>
          </>
        ) : (
          'Hola'
        )}
      </h1>
      {isLoading || !counts ? (
        // Misma caja que la línea real (mt-1 + 28 px de text-lg): el feed no se mueve al llegar los datos.
        <div aria-hidden="true" className="mt-1 flex h-7 items-center">
          <div className="skeleton-shimmer h-5 w-56 max-w-full rounded-lg bg-line/70" />
        </div>
      ) : (
        <p style={{ animationDelay: '120ms' }} className="greeting-enter mt-1 text-lg font-medium text-ink-500 tabular-nums">
          <ContextLine counts={counts} />
        </p>
      )}
      <SmileUnderline />
    </header>
  )
}
