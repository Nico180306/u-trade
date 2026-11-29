import { useEffect, useState } from 'react'

export interface ServerClockState {
  /** Hora actual estimada del servidor en milisegundos UTC. */
  nowMs: number
  /** Desfase calculado (`Date.parse(serverTimeIso) - Date.now()`). `0` si no hay hora válida. */
  offsetMs: number
  /** Indica si `serverTimeIso` era válido y el reloj está sincronizado con el servidor. */
  isSynced: boolean
}

function computeClockSnapshot(serverTimeIso?: string | null): ServerClockState {
  const localNow = Date.now()
  if (!serverTimeIso) {
    return { nowMs: localNow, offsetMs: 0, isSynced: false }
  }

  const parsedServerMs = Date.parse(serverTimeIso)
  if (!Number.isFinite(parsedServerMs)) {
    return { nowMs: localNow, offsetMs: 0, isSynced: false }
  }

  const offsetMs = parsedServerMs - localNow
  return {
    nowMs: localNow + offsetMs,
    offsetMs,
    isSynced: true,
  }
}

/**
 * Sincroniza un reloj local con la hora UTC del servidor (`server_time`) sin depender
 * de que el reloj del dispositivo del usuario esté correctamente configurado.
 */
export function useServerClock(
  serverTimeIso?: string | null,
  intervalMs = 1000,
): ServerClockState {
  const safeIntervalMs =
    Number.isFinite(intervalMs) && intervalMs >= 100 ? Math.floor(intervalMs) : 1000

  const [clockState, setClockState] = useState<ServerClockState>(() =>
    computeClockSnapshot(serverTimeIso),
  )

  useEffect(() => {
    const initial = computeClockSnapshot(serverTimeIso)
    const { offsetMs, isSynced } = initial

    const syncTimeoutId = window.setTimeout(() => {
      setClockState({
        nowMs: Date.now() + offsetMs,
        offsetMs,
        isSynced,
      })
    }, 0)

    const timerId = window.setInterval(() => {
      setClockState({
        nowMs: Date.now() + offsetMs,
        offsetMs,
        isSynced,
      })
    }, safeIntervalMs)

    return () => {
      window.clearTimeout(syncTimeoutId)
      window.clearInterval(timerId)
    }
  }, [serverTimeIso, safeIntervalMs])

  return clockState
}
