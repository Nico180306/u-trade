"""Consultas de solo lectura de ventas y la función pura de fases.

Ningún selector escribe en base de datos (regla 2: los GET son puros).
"""

import uuid
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db.models import Case, Exists, F, OuterRef, Prefetch, Q, QuerySet, Value, When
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


# --- Descubrimiento público (GET /api/v1/sales/) -----------------------------------------------

ECUADOR_TZ = ZoneInfo("America/Guayaquil")
PUBLIC_SALE_SCOPES = ("today", "upcoming", "all")
PUBLIC_SALE_PHASES = (SalePhase.UPCOMING, SalePhase.ACTIVE)


def ecuador_day_utc_bounds(now: datetime | None = None) -> tuple[datetime, datetime]:
    """Día calendario de Guayaquil que contiene `now`, como rango semiabierto [inicio, fin) en UTC.

    Ejemplo: now = 2026-11-30 02:35 UTC es el 29/11 a las 21:35 en Ecuador, así que devuelve
    (2026-11-29 05:00 UTC, 2026-11-30 05:00 UTC). Se usa ZoneInfo (biblioteca estándar) en lugar
    de restar 5 horas a mano, para no depender de que Ecuador nunca cambie de horario.
    """
    now = now or timezone.now()
    local_day = now.astimezone(ECUADOR_TZ).date()
    start_local = datetime.combine(local_day, time.min, tzinfo=ECUADOR_TZ)
    end_local = datetime.combine(local_day + timedelta(days=1), time.min, tzinfo=ECUADOR_TZ)
    return start_local.astimezone(UTC), end_local.astimezone(UTC)


def _public_active_items() -> Prefetch:
    """Solo los ítems activos, ya ordenados, en `sale.active_items` (una sola consulta extra)."""
    return Prefetch(
        "items",
        queryset=SaleItem.objects.filter(is_active=True).order_by(
            "display_order", "created_at", "id"
        ),
        to_attr="active_items",
    )


def _public_sales_base(now: datetime) -> QuerySet[ScheduledSale]:
    """Ventas reservables por el público: PUBLISHED, vendedor y usuario activos, con al menos un
    ítem activo y ends_at > now (solo UPCOMING o ACTIVE; nunca RECONCILING ni CLOSED)."""
    has_active_items = Exists(SaleItem.objects.filter(sale_id=OuterRef("pk"), is_active=True))
    return (
        ScheduledSale.objects.filter(
            status=SaleStatus.PUBLISHED,
            seller__is_active=True,
            seller__user__is_active=True,
            ends_at__gt=now,
        )
        .filter(has_active_items)
        .select_related("seller")
        .prefetch_related(_public_active_items())
    )


def list_public_sales(
    *,
    scope: str = "today",
    phase: str | None = None,
    seller_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> QuerySet[ScheduledSale]:
    """Listado público de ventas, sin N+1: 1 consulta de ventas + vendedor y 1 de ítems activos.

    - scope="today": ventas cuyo [starts_at, ends_at) se cruza con el día de hoy en Ecuador y que
      siguen abiertas (starts_at < fin del día y ends_at > now).
    - scope="upcoming" o "all": todas las reservables (ends_at > now).
    - phase: UPCOMING (starts_at > now) o ACTIVE (starts_at <= now < ends_at).
    - Orden: primero ACTIVE (la que cierra antes primero), luego UPCOMING (la que abre antes).
    La validación de los parámetros vive en el serializer de la vista.
    """
    now = now or timezone.now()
    queryset = _public_sales_base(now)

    if scope == "today":
        _, end_of_today = ecuador_day_utc_bounds(now)
        queryset = queryset.filter(starts_at__lt=end_of_today)
    if phase == SalePhase.UPCOMING:
        queryset = queryset.filter(starts_at__gt=now)
    elif phase == SalePhase.ACTIVE:
        queryset = queryset.filter(starts_at__lte=now)
    if seller_id is not None:
        queryset = queryset.filter(seller_id=seller_id)

    is_active_now = Q(starts_at__lte=now)
    return queryset.annotate(
        _phase_rank=Case(When(is_active_now, then=Value(0)), default=Value(1)),
        _sort_at=Case(When(is_active_now, then=F("ends_at")), default=F("starts_at")),
    ).order_by("_phase_rank", "_sort_at", "id")


def get_public_sale_detail(
    sale_id: uuid.UUID, *, now: datetime | None = None
) -> ScheduledSale | None:
    """Detalle público de una venta reservable; None si no lo es (la vista responde 404)."""
    now = now or timezone.now()
    return _public_sales_base(now).filter(pk=sale_id).first()
