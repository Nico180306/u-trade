export type ReportTargetType = 'SALE' | 'SELLER' | 'REVIEW'

export type ReportCategory =
  | 'FRAUD'
  | 'INAPPROPRIATE_CONTENT'
  | 'PROHIBITED_ITEM'
  | 'HARASSMENT'
  | 'SPAM'
  | 'OTHER'

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED'

export interface ReportCreateRequest {
  target_type: ReportTargetType
  target_id: string
  category: ReportCategory
  reason: string
}

export interface Report {
  id: string
  target_type: ReportTargetType
  target_id: string
  category: ReportCategory
  status: ReportStatus
  created_at: string
}

export interface ReportModalProps {
  open: boolean
  onClose: () => void
  targetType: ReportTargetType
  targetId: string
  targetLabel: string
}
