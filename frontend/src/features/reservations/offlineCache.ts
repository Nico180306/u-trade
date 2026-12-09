import type { ReservationQRResponse } from '../qr-validation/api/qrValidationApi'
import type { Reservation, ReservationDetail } from './api/reservationsApi'

export const OFFLINE_TICKETS_STORAGE_KEY = 'utrade:offline-tickets:v1'

interface OfflineTicketsStore {
  userId: string
  updatedAt: string
  reservations: Record<string, Reservation>
  qrTickets: Record<string, ReservationQRResponse>
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null
    }
    return window.localStorage
  } catch {
    return null
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStore(expectedUserId: string): OfflineTicketsStore | null {
  const storage = getStorage()
  if (!storage || !expectedUserId) {
    return null
  }
  try {
    const raw = storage.getItem(OFFLINE_TICKETS_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (
      !isObjectRecord(parsed) ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.updatedAt !== 'string' ||
      !isObjectRecord(parsed.reservations) ||
      !isObjectRecord(parsed.qrTickets)
    ) {
      storage.removeItem(OFFLINE_TICKETS_STORAGE_KEY)
      return null
    }
    if (parsed.userId !== expectedUserId) {
      return null
    }
    return {
      userId: parsed.userId,
      updatedAt: parsed.updatedAt,
      reservations: parsed.reservations as Record<string, Reservation>,
      qrTickets: parsed.qrTickets as Record<string, ReservationQRResponse>,
    }
  } catch {
    return null
  }
}

function writeStore(store: OfflineTicketsStore): void {
  const storage = getStorage()
  if (!storage) {
    return
  }
  try {
    storage.setItem(OFFLINE_TICKETS_STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Quota excedida o modo privado restrictivo: continuar sin fallar.
  }
}

function createEmptyStore(userId: string): OfflineTicketsStore {
  return {
    userId,
    updatedAt: new Date().toISOString(),
    reservations: {},
    qrTickets: {},
  }
}

/**
 * Sanitiza la reserva antes de persistirla en localStorage:
 * - Omite `contact_phone` del vendedor para cumplir minimización de datos (LOPDP).
 * - Conserva únicamente los campos necesarios para mostrar el ticket offline.
 */
function sanitizeReservationForOffline(reservation: Reservation | ReservationDetail): Reservation {
  return {
    id: reservation.id,
    public_code: reservation.public_code,
    status: reservation.status,
    total_amount_snapshot: reservation.total_amount_snapshot,
    sale: {
      id: reservation.sale.id,
      title: reservation.sale.title,
      location_text: reservation.sale.location_text,
      starts_at: reservation.sale.starts_at,
      ends_at: reservation.sale.ends_at,
      status: reservation.sale.status,
      phase: reservation.sale.phase,
      accepted_payment_methods: [...reservation.sale.accepted_payment_methods],
    },
    seller: {
      id: reservation.seller.id,
      venture_name: reservation.seller.venture_name,
      contact_phone: null,
    },
    items: reservation.items.map((line) => ({
      id: line.id,
      sale_item_id: line.sale_item_id,
      item_name_snapshot: line.item_name_snapshot,
      unit_price_snapshot: line.unit_price_snapshot,
      quantity: line.quantity,
    })),
    can_cancel: reservation.can_cancel,
    cancel_deadline_at: reservation.cancel_deadline_at,
    can_review: reservation.can_review,
    review_ineligibility_reason: reservation.review_ineligibility_reason,
    cancelled_at: reservation.cancelled_at,
    cancellation_reason: reservation.cancellation_reason,
    delivered_at: reservation.delivered_at,
    created_at: reservation.created_at,
    updated_at: reservation.updated_at,
  }
}

export function clearOfflineTicketsCache(): void {
  const storage = getStorage()
  if (!storage) {
    return
  }
  try {
    storage.removeItem(OFFLINE_TICKETS_STORAGE_KEY)
  } catch {
    // Ignorar errores de almacenamiento.
  }
}

export function saveOfflineReservationsList(userId: string, reservations: Reservation[]): void {
  if (!userId) return
  const existing = readStore(userId) ?? createEmptyStore(userId)
  const confirmedReservations: Record<string, Reservation> = {}
  const activeIds = new Set<string>()

  for (const reservation of reservations) {
    if (reservation.status === 'CONFIRMED') {
      confirmedReservations[reservation.id] = sanitizeReservationForOffline(reservation)
      activeIds.add(reservation.id)
    }
  }

  const prunedQrTickets: Record<string, ReservationQRResponse> = {}
  for (const [reservationId, ticket] of Object.entries(existing.qrTickets)) {
    if (activeIds.has(reservationId)) {
      prunedQrTickets[reservationId] = ticket
    }
  }

  writeStore({
    userId,
    updatedAt: new Date().toISOString(),
    reservations: confirmedReservations,
    qrTickets: prunedQrTickets,
  })
}

export function upsertOfflineReservation(
  userId: string,
  reservation: Reservation | ReservationDetail,
): void {
  if (!userId) return
  const store = readStore(userId) ?? createEmptyStore(userId)

  if (reservation.status === 'CONFIRMED') {
    store.reservations[reservation.id] = sanitizeReservationForOffline(reservation)
  } else {
    delete store.reservations[reservation.id]
    delete store.qrTickets[reservation.id]
  }
  store.updatedAt = new Date().toISOString()
  writeStore(store)
}

export function removeOfflineReservation(userId: string, reservationId: string): void {
  if (!userId) return
  const store = readStore(userId)
  if (!store) return
  delete store.reservations[reservationId]
  delete store.qrTickets[reservationId]
  store.updatedAt = new Date().toISOString()
  writeStore(store)
}

export function saveOfflineQrTicket(userId: string, qr: ReservationQRResponse): void {
  if (!userId) return
  const store = readStore(userId) ?? createEmptyStore(userId)
  store.qrTickets[qr.reservation_id] = {
    reservation_id: qr.reservation_id,
    public_code: qr.public_code,
    qr_payload: qr.qr_payload,
    server_time: qr.server_time,
  }
  store.updatedAt = new Date().toISOString()
  writeStore(store)
}

export function loadOfflineReservationsList(
  userId: string,
): { results: Reservation[]; server_time: string; savedAt: string } | null {
  const store = readStore(userId)
  if (!store) {
    return null
  }
  const results = Object.values(store.reservations).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  )
  if (results.length === 0) {
    return null
  }
  return {
    results,
    server_time: store.updatedAt,
    savedAt: store.updatedAt,
  }
}

export function loadOfflineReservationDetail(
  userId: string,
  reservationId: string,
): { reservation: ReservationDetail; savedAt: string } | null {
  const store = readStore(userId)
  if (!store) {
    return null
  }
  const cached = store.reservations[reservationId]
  if (!cached) {
    return null
  }
  return {
    reservation: {
      ...cached,
      server_time: store.updatedAt,
    },
    savedAt: store.updatedAt,
  }
}

export function loadOfflineQrTicket(
  userId: string,
  reservationId: string,
): { qr: ReservationQRResponse; savedAt: string } | null {
  const store = readStore(userId)
  if (!store) {
    return null
  }
  const cached = store.qrTickets[reservationId]
  if (!cached) {
    return null
  }
  return {
    qr: cached,
    savedAt: store.updatedAt,
  }
}

export function hasOfflineQrTicket(userId: string, reservationId: string): boolean {
  const store = readStore(userId)
  return Boolean(store?.qrTickets[reservationId])
}
