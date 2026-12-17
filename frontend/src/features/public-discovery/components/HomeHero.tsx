import { useEffect, useState } from 'react'
import type { PickupSource } from '../homeFeature'
import { ActiveOrderPill } from './ActiveOrderPill'
import { GreetingHeader, type GreetingCounts } from './GreetingHeader'

export interface HomeHeroProps {
  /** `null` = sin sesión. */
  fullName: string | null
  counts: GreetingCounts | null
  /** Pedidos del usuario (vacío sin sesión): alimentan solo el acceso rápido al retiro. */
  reservations: PickupSource[]
  nowMs: number
  isLoading: boolean
}

/** true pasados 120 px de scroll (para desvanecer el saludo). */
function useScrolledPast(offsetPx = 120): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    function onScroll() {
      setPast(window.scrollY > offsetPx)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [offsetPx])
  return past
}

/**
 * Zona superior del Inicio: saludo tipográfico y, solo si hay un retiro próximo, la píldora de acceso
 * al pedido. Al bajar más de 120 px se desvanece con opacity + transform (sin animar la altura).
 */
export function HomeHero({ fullName, counts, reservations, nowMs, isLoading }: HomeHeroProps) {
  const scrolledPast = useScrolledPast()

  return (
    <section
      aria-label="Saludo"
      className={`transition duration-200 ease-out motion-reduce:transition-opacity ${scrolledPast ? '-translate-y-2 opacity-0' : 'translate-y-0 opacity-100'}`}
    >
      <GreetingHeader fullName={fullName} counts={counts} isLoading={isLoading} nowMs={nowMs} />
      <ActiveOrderPill reservations={reservations} nowMs={nowMs} />
    </section>
  )
}
