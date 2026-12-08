export interface OwnReportTargetParams {
  isOwnContent?: boolean
  targetOwnerId?: string | number | null
  targetSellerProfileId?: string | number | null
  currentUserId?: string | number | null
  currentUserSellerProfileId?: string | number | null
}

/**
 * Determina si el elemento objetivo pertenece al usuario autenticado actual.
 * Soporta tanto la bandera explícita del backend (`isOwnContent`, p. ej. reseñas sin exponer buyer_id)
 * como la comparación por `targetOwnerId` (user.id) o `targetSellerProfileId` (user.seller_profile_id).
 */
export function isOwnReportTarget(params: OwnReportTargetParams): boolean {
  if (params.isOwnContent) {
    return true
  }
  if (
    params.targetOwnerId != null &&
    params.currentUserId != null &&
    String(params.targetOwnerId) === String(params.currentUserId)
  ) {
    return true
  }
  if (
    params.targetSellerProfileId != null &&
    params.currentUserSellerProfileId != null &&
    String(params.targetSellerProfileId) === String(params.currentUserSellerProfileId)
  ) {
    return true
  }
  return false
}
