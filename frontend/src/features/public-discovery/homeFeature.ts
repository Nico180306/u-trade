/** Reserva mínima que necesita el acceso rápido del Inicio (subconjunto de /reservations/me/). */
export interface PickupSource {
  id: string
  status: string
  sale: { starts_at: string; ends_at: string }
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Pedidos CONFIRMED con retiro hoy o en las próximas 24 h: la venta ya empezó o empieza en < 24 h
 * y todavía no termina. Ordenados por el que cierra primero.
 */
export function activePickups<T extends PickupSource>(reservations: T[], nowMs: number): T[] {
  return reservations
    .filter((reservation) => {
      if (reservation.status !== 'CONFIRMED') return false
      const starts = Date.parse(reservation.sale.starts_at)
      const ends = Date.parse(reservation.sale.ends_at)
      return ends > nowMs && starts - nowMs < DAY_MS
    })
    .sort((a, b) => Date.parse(a.sale.ends_at) - Date.parse(b.sale.ends_at))
}

/** "Buenos días" (05:00–11:59), "Buenas tardes" (12:00–18:59), "Buenas noches" (19:00–04:59), hora de Ecuador. */
export function greetingForHour(nowMs: number): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Guayaquil' }).format(nowMs),
  )
  if (hour >= 5 && hour < 12) return 'Buenos días'
  if (hour >= 12 && hour < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Solo el primer nombre; nunca el correo. */
export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? '').trim().split(/\s+/)[0] ?? ''
}
