"""Consultas de solo lectura de reportes: visibilidad pública del objetivo reportado."""

import uuid

from apps.reports.models import ReportTargetType
from apps.reviews.models import Review
from apps.sales.models import SaleStatus, ScheduledSale
from apps.sellers.models import SellerProfile


def visible_target_owner_id(target_type: str, target_id: uuid.UUID) -> uuid.UUID | None:
    """user_id del dueño de un objetivo visible públicamente, o None si no existe o no es visible.

    Un objetivo no visible responde igual que uno inexistente (404): así la API no permite
    enumerar ids de borradores, perfiles inactivos o reseñas ocultas.

    - SELLER: perfil activo (mismo criterio que GET /sellers/{id}/). Dueño: el vendedor.
    - SALE: no DRAFT y de un vendedor activo (incluye ventas ya cerradas o canceladas: se puede
      reportar lo ocurrido en ellas). Dueño: el vendedor.
    - REVIEW: no oculta y de un vendedor activo (lo que muestra GET /sellers/{id}/reviews/).
      Dueño: el comprador que la escribió.
    """
    if target_type == ReportTargetType.SELLER:
        queryset = SellerProfile.objects.filter(pk=target_id, is_active=True).values_list(
            "user_id", flat=True
        )
    elif target_type == ReportTargetType.SALE:
        queryset = (
            ScheduledSale.objects.filter(pk=target_id, seller__is_active=True)
            .exclude(status=SaleStatus.DRAFT)
            .values_list("seller__user_id", flat=True)
        )
    elif target_type == ReportTargetType.REVIEW:
        queryset = Review.objects.filter(
            pk=target_id, hidden_at__isnull=True, seller__is_active=True
        ).values_list("buyer_id", flat=True)
    else:
        return None
    return queryset.first()
