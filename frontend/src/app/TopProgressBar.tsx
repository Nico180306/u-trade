import { focusManager, onlineManager, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { isSilentRefetch } from '../shared/lib/queryMeta'

/** Esperas más cortas que esto no muestran la barra: sin parpadeos en respuestas rápidas. */
const SHOW_DELAY_MS = 250
/** Lo que tarda en completarse y desvanecerse al terminar (ver .top-progress-done en index.css). */
const FINISH_MS = 400
/** Las recargas que dispara el sistema (volver a la pestaña, recuperar la conexión) son silenciosas. */
const SYSTEM_TRIGGER_WINDOW_MS = 1000
/** Un reintento tras un error cuenta solo si lo pidió el usuario (toque o tecla) hace menos de esto. */
const USER_TRIGGER_WINDOW_MS = 1000

type BarPhase = 'hidden' | 'running' | 'done'

/**
 * Cuántas consultas "visibles" se están recargando: ya tenían datos y no son polling (meta
 * silentRefetch), o quedaron en error y el usuario pulsó Reintentar. Nunca las que dispara el sistema.
 * La primera carga de una consulta no cuenta: esa la cubre el Skeleton de la pantalla.
 */
function useVisibleRefetchCount(): number {
  const queryClient = useQueryClient()
  const [count, setCount] = useState(0)

  useEffect(() => {
    const loud = new Set<string>()
    let lastSystemTriggerAt = 0
    let lastUserInputAt = 0
    const markSystemTrigger = (active: boolean) => {
      if (active) lastSystemTriggerAt = Date.now()
    }
    const markUserInput = () => {
      lastUserInputAt = Date.now()
    }
    const unsubscribeFocus = focusManager.subscribe(markSystemTrigger)
    const unsubscribeOnline = onlineManager.subscribe(markSystemTrigger)
    window.addEventListener('pointerdown', markUserInput, true)
    window.addEventListener('keydown', markUserInput, true)

    const unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
      const { query } = event
      const before = loud.size
      if (event.type === 'updated' && event.action.type === 'fetch') {
        const { state } = query
        const now = Date.now()
        // Al empezar un refetch sin datos, TanStack ya pasó el estado de 'error' a 'pending':
        // el último resultado fue un error si errorUpdatedAt es posterior a dataUpdatedAt.
        const lastResultWasError = state.errorUpdatedAt > state.dataUpdatedAt
        const userRetry = lastResultWasError && now - lastUserInputAt < USER_TRIGGER_WINDOW_MS
        const refreshOfShownData = state.data !== undefined && !isSilentRefetch(query.meta)
        const systemTriggered = now - lastSystemTriggerAt < SYSTEM_TRIGGER_WINDOW_MS
        if (userRetry || (refreshOfShownData && !systemTriggered)) loud.add(query.queryHash)
      } else if (event.type === 'removed' || query.state.fetchStatus !== 'fetching') {
        loud.delete(query.queryHash)
      }
      if (loud.size !== before) setCount(loud.size)
    })

    return () => {
      unsubscribeCache()
      unsubscribeFocus()
      unsubscribeOnline()
      window.removeEventListener('pointerdown', markUserInput, true)
      window.removeEventListener('keydown', markUserInput, true)
    }
  }, [queryClient])

  return count
}

/**
 * Barra fina de marca sobre la cabecera para recargas de datos que ya están en pantalla (y los
 * "Reintentar"). Los guardados no cuentan: ya muestran su spinner en el botón. Aparece tras 250 ms;
 * con reduce-motion no avanza, solo se muestra y se oculta. Es decorativa: cada pantalla anuncia
 * sus propios estados.
 */
export function TopProgressBar() {
  const busy = useVisibleRefetchCount() > 0
  const [phase, setPhase] = useState<BarPhase>('hidden')

  useEffect(() => {
    let next: BarPhase | null = null
    let delay = 0
    if (busy && phase !== 'running') {
      next = 'running'
      // Si otra espera empieza mientras la barra termina, sigue sin volver a esperar.
      delay = phase === 'done' ? 0 : SHOW_DELAY_MS
    } else if (!busy && phase === 'running') {
      next = 'done'
    } else if (!busy && phase === 'done') {
      next = 'hidden'
      delay = FINISH_MS
    }
    if (next === null) return
    const target = next
    const timer = window.setTimeout(() => setPhase(target), delay)
    return () => window.clearTimeout(timer)
  }, [busy, phase])

  if (phase === 'hidden') return null

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-[70] h-[3px] overflow-hidden"
    >
      <div
        className={[
          'h-full w-full origin-left rounded-r-full bg-brand-500',
          phase === 'running' ? 'top-progress-running' : 'top-progress-done',
        ].join(' ')}
      />
    </div>
  )
}
