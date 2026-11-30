"""Consultas de solo lectura de ventas y la función pura de fases.

Ningún selector escribe en base de datos (regla 2: los GET son puros).
"""

import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.db.models import Prefetch, QuerySet
from django.utils import timezone

from apps.sales.models import SaleItem, SalePhase, SaleStatus, ScheduledSale


def reconciliation_window() -> timedelta:
    return timedelta(hours=settings.RECONCILIATION_WINDOW_HOURS)


def sale_phase(sale: ScheduledSale, now: datetime | None = None) -> str | None:
    """Fase derivada de una venta. Función pura: solo lee `sale` y `now`, nunca la base de datos.

    - Si la venta no está PUBLISHED no tiene fase (None).
    - now < starts_at                                  -> UPCOMING
    - starts_at <= now < ends_at                       -> ACTIVE
    - ends_at <= now < ends_at + ventana de conciliación -> RECONCILING
    - now >= ends_at + ventana de conciliación         -> CLOSED
    """
    if sale.status != SaleStatus.PUBLISHED:
        return None
    now = now or timezone.now()
    if now < sale.starts_at:
        return SalePhase.UPCOMING
    if now < sale.ends_at:
        return SalePhase.ACTIVE
    if now < sale.ends_at + reconciliation_window():
        return SalePhase.RECONCILING
    return SalePhase.CLOSED


def sale_item_has_reservations(item: SaleItem) -> bool:
    """True si el ítem tiene reservas CONFIRMED o DELIVERED (bloquean cambiar su precio)."""
    # Import diferido: reservations depende de sales, no al revés a nivel de módulo.
    from apps.reservations.models import ReservationItem, ReservationStatus

    return ReservationItem.objects.filter(
        sale_item=item,
        reservation__status__in=[ReservationStatus.CONFIRMED, ReservationStatus.DELIVERED],
    ).exists()


def sale_item_has_any_reservation(item: SaleItem) -> bool:
    """True si el ítem aparece en cualquier reserva, en cualquier estado (bloquea borrarlo)."""
    from apps.reservations.models import ReservationItem

    return ReservationItem.objects.filter(sale_item=item).exists()


def seller_has_blocking_published_sales(user) -> bool:
    """True si el usuario tiene ventas PUBLISHED en fase UPCOMING, ACTIVE o RECONCILING.

    Equivale a `ends_at + ventana > now`, escrito como `ends_at > now - ventana` para poder
    usar el índice.
    """
    limit = timezone.now() - reconciliation_window()
    return ScheduledSale.objects.filter(
        seller__user=user, status=SaleStatus.PUBLISHED, ends_at__gt=limit
    ).exists()


def _ordered_items() -> Prefetch:
    return Prefetch(
        "items", queryset=SaleItem.objects.order_by("display_order", "created_at", "id")
    )


def list_seller_sales(seller_profile, *, status: str | None = None) -> QuerySet[ScheduledSale]:
    """Ventas del vendedor dueño, con sus ítems precargados (sin N+1)."""
    queryset = (
        ScheduledSale.objects.filter(seller=seller_profile)
        .select_related("seller")
        .prefetch_related(_ordered_items())
        .order_by("-starts_at", "id")
    )
    if status:
        queryset = queryset.filter(status=status)
    return queryset


def get_seller_sale(seller_profile, sale_id: uuid.UUID) -> ScheduledSale | None:
    """Detalle de una venta SOLO si pertenece al vendedor; si no, None (la vista responde 404)."""
    return (
        ScheduledSale.objects.filter(pk=sale_id, seller=seller_profile)
        .select_related("seller")
        .prefetch_related(_ordered_items())
        .first()
    )


def list_sale_items(seller_profile, sale_id: uuid.UUID) -> QuerySet[SaleItem]:
    return SaleItem.objects.filter(sale_id=sale_id, sale__seller=seller_profile).order_by(
        "display_order", "created_at", "id"
    )


def get_sale_item(seller_profile, sale_id: uuid.UUID, item_id: uuid.UUID) -> SaleItem | None:
    return (
        SaleItem.objects.filter(pk=item_id, sale_id=sale_id, sale__seller=seller_profile)
        .select_related("sale")
        .first()
    )
