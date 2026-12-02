// TODO: reemplazar por los tipos de schema.d.ts tras el merge de feature/reviews-moderation-be.
export type ReportTargetType = 'SALE' | 'SELLER' | 'REVIEW'

export type ReportStatus = 'OPEN' | 'RESOLVED'

export interface ReportModalProps {
  open: boolean
  onClose: () => void
  targetType: ReportTargetType
  targetId: string
  targetLabel: string
}
