import type { ReviewIneligibilityReason } from './api/reviewsApi'

export function getReviewIneligibilityMessage(
  reason: ReviewIneligibilityReason | null,
): string {
  switch (reason) {
    case 'NOT_DELIVERED':
      return 'Podrás dejar una reseña cuando la entrega se registre.'
    case 'ALREADY_REVIEWED':
      return 'Ya enviaste una reseña para este emprendimiento.'
    case 'SELLER_COOLDOWN_30D':
      return 'Ya calificaste a este emprendimiento en los últimos 30 días.'
    default:
      return 'La reseña no está disponible para esta reserva.'
  }
}
