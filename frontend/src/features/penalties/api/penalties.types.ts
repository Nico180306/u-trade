// TODO: reemplazar por los tipos de schema.d.ts tras el merge de feature/penalties-be.
export type NoShowDisputeStatus = 'OPEN' | 'APPROVED' | 'REJECTED'

export interface ActiveSuspension {
  id: string
  starts_at: string
  ends_at: string
  reason: string
}

export interface PenaltyStrike {
  id: string
  reservation_id: string
  public_code: string
  sale_title: string
  issued_at: string
  revoked_at: string | null
  revocation_reason: string | null
  is_active_in_window: boolean
}

export interface NoShowDispute {
  id: string
  reservation_id: string
  public_code: string
  sale_title: string
  reason: string
  status: NoShowDisputeStatus
  created_at: string
  resolved_at: string | null
  resolution_note: string | null
}

export interface MyPenaltiesResponse {
  server_time: string
  active_strikes_30d: number
  strikes_threshold: number
  active_suspension: ActiveSuspension | null
  strikes: PenaltyStrike[]
  disputes: NoShowDispute[]
}

export interface CreateNoShowDisputeRequest {
  reason: string
}
