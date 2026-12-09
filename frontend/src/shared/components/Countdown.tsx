import { useEffect, useRef } from 'react'
import { useServerClock } from '../hooks/useServerClock'

export interface CountdownProps {
  /** Marca de tiempo destino en UTC ISO-8601. */
  targetIso: string
  /** Hora UTC del servidor (`server_time`) para compensar desfases del dispositivo. */
  serverTimeIso?: string | null
  /** Intervalo de refresco en ms (por defecto 1000 ms). */
  intervalMs?: number
  /** Texto mostrado cuando la cuenta regresiva llega a cero. */
  expiredLabel?: string
  /** Prefijo opcional (ej. "Termina en "). */
  prefix?: string
  className?: string
  /** Clase extra cuando falta menos de una hora (ej. color ámbar). */
  urgentClassName?: string
  /** Se ejecuta una sola vez al expirar (se reinicia si cambia `targetIso`). */
  onExpire?: () => void
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatCountdownDuration(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const days = Math.floor(totalSeconds / 86_400)
  const hours = Math.floor((totalSeconds % 86_400) / 3_600)
  const minutes = Math.floor((totalSeconds % 3_600) / 60)
  const seconds = totalSeconds % 60

  // Los segundos solo aportan cuando falta menos de una hora; antes distraen y hacen ruido visual.
  if (days > 0) {
    return `${days}d ${hours}h`
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`
  }
  return `${pad2(minutes)}m ${pad2(seconds)}s`
}

export function Countdown({
  targetIso,
  serverTimeIso,
  intervalMs = 1000,
  expiredLabel = 'Finalizada',
  prefix,
  className = '',
  urgentClassName = '',
  onExpire,
}: CountdownProps) {
  const { nowMs } = useServerClock(serverTimeIso, intervalMs)
  const targetMs = Date.parse(targetIso)
  const isTargetValid = Number.isFinite(targetMs)
  const remainingMs = isTargetValid ? Math.max(0, targetMs - nowMs) : 0
  const isExpired = isTargetValid && remainingMs <= 0

  const onExpireRef = useRef(onExpire)
  const firedForTargetRef = useRef<string | null>(null)

  useEffect(() => {
    onExpireRef.current = onExpire
  }, [onExpire])

  useEffect(() => {
    firedForTargetRef.current = null
  }, [targetIso])

  useEffect(() => {
    if (!isTargetValid) {
      return
    }

    if (!isExpired) {
      if (firedForTargetRef.current === targetIso) {
        firedForTargetRef.current = null
      }
      return
    }

    if (firedForTargetRef.current !== targetIso) {
      firedForTargetRef.current = targetIso
      onExpireRef.current?.()
    }
  }, [isExpired, isTargetValid, targetIso])

  const isUrgent = isTargetValid && !isExpired && remainingMs < 60 * 60 * 1000

  const displayText = !isTargetValid
    ? expiredLabel
    : isExpired
      ? expiredLabel
      : `${prefix ?? ''}${formatCountdownDuration(remainingMs)}`

  return (
    <time
      dateTime={isTargetValid ? targetIso : undefined}
      aria-live="off"
      className={['tabular-nums', className, isUrgent ? urgentClassName : ''].filter(Boolean).join(' ')}
    >
      {displayText}
    </time>
  )
}
