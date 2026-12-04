"""Consultas de solo lectura de reportes: visibilidad pública y resolución de objetivos."""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass

from apps.reports.models import Report, ReportTargetType
from apps.reviews.models import Review
from apps.sales.models import SaleStatus, ScheduledSale
from apps.sellers.models import SellerProfile


@dataclass(frozen=True)
class ReportTargetSummary:
    """Resumen legible de un objetivo reportado y su vista de cambio en Django Admin."""

    label: str
    admin_url_name: str


def resolve_report_targets(
    reports: Iterable[Report],
) -> dict[tuple[str, uuid.UUID], ReportTargetSummary]:
    """Resuelve en bloque (target_type, target_id) -> resumen legible (máx. 1 query por tipo)."""
    sale_ids: set[uuid.UUID] = set()
    seller_ids: set[uuid.UUID] = set()
    review_ids: set[uuid.UUID] = set()

    for report in reports:
        if report.target_type == ReportTargetType.SALE:
            sale_ids.add(report.target_id)
        elif report.target_type == ReportTargetType.SELLER:
            seller_ids.add(report.target_id)
        elif report.target_type == ReportTargetType.REVIEW:
            review_ids.add(report.target_id)

    resolved: dict[tuple[str, uuid.UUID], ReportTargetSummary] = {}

    if sale_ids:
        for sale in ScheduledSale.objects.select_related("seller").filter(pk__in=sale_ids):
            resolved[(ReportTargetType.SALE, sale.pk)] = ReportTargetSummary(
                label=f"{sale.title} — {sale.seller.venture_name}",
                admin_url_name="admin:sales_scheduledsale_change",
            )

    if seller_ids:
        for seller in SellerProfile.objects.filter(pk__in=seller_ids):
            resolved[(ReportTargetType.SELLER, seller.pk)] = ReportTargetSummary(
                label=seller.venture_name,
                admin_url_name="admin:sellers_sellerprofile_change",
            )

    if review_ids:
        for review in Review.objects.select_related("seller", "buyer").filter(pk__in=review_ids):
            resolved[(ReportTargetType.REVIEW, review.pk)] = ReportTargetSummary(
                label=f"{review.seller.venture_name} — {review.buyer.email} ({review.rating}★)",
                admin_url_name="admin:reviews_review_change",
            )

    return resolved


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
