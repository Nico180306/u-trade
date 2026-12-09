import { Countdown } from '../../../shared/components'
import { ClockIcon } from '../../../shared/components/icons'
import type { PublicSalePhase } from '../api'

export interface CountdownChipProps {
  phase: PublicSalePhase
  startsAt: string
  endsAt: string
  serverTime: string
}

/** Chip "glass" con la cuenta regresiva; se vuelve ámbar cuando falta menos de una hora. */
export function CountdownChip({ phase, startsAt, endsAt, serverTime }: CountdownChipProps) {
  if (phase !== 'ACTIVE' && phase !== 'UPCOMING') {
    return null
  }
  const isActive = phase === 'ACTIVE'

  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-full bg-white/85 px-2.5 text-xs font-semibold text-ink-900 shadow-xs backdrop-blur-md transition-colors duration-200 has-[.is-urgent]:bg-accent-100/95 has-[.is-urgent]:text-accent-800">
      <ClockIcon className="h-3.5 w-3.5 shrink-0" />
      <Countdown
        targetIso={isActive ? endsAt : startsAt}
        serverTimeIso={serverTime}
        prefix={isActive ? 'Cierra en ' : 'Empieza en '}
        expiredLabel={isActive ? 'Cerrando' : 'Empezando'}
        urgentClassName="is-urgent"
      />
    </span>
  )
}
