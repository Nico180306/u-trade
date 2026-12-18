import { CheckIcon } from '../../../shared/components/icons'
import { WalkingStudent } from '../../../shared/components/WalkingStudent'

export interface SuccessHeroProps {
  title: string
  subtitle: string
  /** Confeti breve: solo la primera vez que se muestra (nunca al recargar). */
  celebrate?: boolean
}

const CONFETTI_PIECES = [
  { left: '5%', delay: '0ms', color: 'bg-brand-500', rotate: '12deg' },
  { left: '11%', delay: '180ms', color: 'bg-brand-spark', rotate: '-20deg' },
  { left: '17%', delay: '60ms', color: 'bg-brand-mint', rotate: '30deg' },
  { left: '24%', delay: '260ms', color: 'bg-star', rotate: '-8deg' },
  { left: '30%', delay: '120ms', color: 'bg-brand-700', rotate: '24deg' },
  { left: '37%', delay: '20ms', color: 'bg-brand-spark', rotate: '-30deg' },
  { left: '44%', delay: '220ms', color: 'bg-brand-mint', rotate: '16deg' },
  { left: '51%', delay: '80ms', color: 'bg-brand-500', rotate: '-14deg' },
  { left: '58%', delay: '300ms', color: 'bg-star', rotate: '8deg' },
  { left: '64%', delay: '40ms', color: 'bg-brand-spark', rotate: '20deg' },
  { left: '71%', delay: '200ms', color: 'bg-brand-700', rotate: '-24deg' },
  { left: '77%', delay: '100ms', color: 'bg-brand-mint', rotate: '10deg' },
  { left: '84%', delay: '240ms', color: 'bg-brand-500', rotate: '-6deg' },
  { left: '90%', delay: '140ms', color: 'bg-star', rotate: '28deg' },
  { left: '96%', delay: '280ms', color: 'bg-brand-spark', rotate: '-18deg' },
]

/**
 * Celebración corta tras reservar. El muñeco (WalkingStudent) se usa tal cual: solo cambia el
 * contenedor que lo rodea (tamaño fijo, círculo detrás y un check superpuesto aparte).
 */
export function SuccessHero({ title, subtitle, celebrate = false }: SuccessHeroProps) {
  return (
    <section
      role="status"
      className="card-enter relative overflow-hidden rounded-3xl bg-linear-to-b from-brand-50 to-surface p-6 text-center shadow-soft"
    >
      {celebrate && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-56">
          {CONFETTI_PIECES.map((piece) => (
            <span
              key={piece.left}
              className={`confetti-piece absolute top-0 h-3 w-2 rounded-sm ${piece.color}`}
              style={{ left: piece.left, animationDelay: piece.delay, rotate: piece.rotate }}
            />
          ))}
        </div>
      )}

      <div className="relative mx-auto h-28 w-28">
        <span aria-hidden="true" className="absolute inset-2 rounded-full bg-brand-100/80" />
        <div className="relative z-10 flex h-full w-full items-end justify-center pb-1">
          <WalkingStudent pose="wave" className="h-24 w-auto" />
        </div>
        <span
          aria-hidden="true"
          className="badge-pop absolute right-1 bottom-2 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-brand-solid text-white ring-4 ring-surface"
        >
          <CheckIcon className="h-4 w-4" strokeWidth={3} />
        </span>
      </div>

      <h1 className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">{title}</h1>
      <p className="mx-auto mt-1.5 max-w-xs text-[15px] leading-snug text-ink-500">{subtitle}</p>
    </section>
  )
}
