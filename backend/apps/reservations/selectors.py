"""Consultas de solo lectura de reservas y funciones puras de reglas temporales.

Ningún selector escribe en base de datos (Regla 2). Las funciones de tiempo reciben `now`
explícito (o usan timezone.now()) y nunca persisten nada: `can_cancel`, `can_release` y sus
fechas se derivan en cada respuesta (Regla 5).
"""

import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.db.models import Exists, OuterRef, Prefetch, QuerySet, Subquery
from django.utils import timezone

from apps.reservations.models import Reservation, ReservationItem, ReservationStatus
from apps.sales.models import SalePhase, SaleStatus, ScheduledSale
from apps.sales.selectors import sale_phase

# --- Reglas temporales puras -----------------------------------------------------------------


def cancel_deadline_at(sale: ScheduledSale) -> datetime:
    """Último instante en que el comprador puede cancelar: ends_at - CANCELLATION_CUTOFF."""
    return sale.ends_at - timedelta(minutes=settings.CANCELLATION_CUTOFF_MINUTES)


def can_cancel(reservation: Reservation, now: datetime | None = None) -> bool:
    """CONFIRMED, venta PUBLISHED y now <= ends_at - 30 min (blueprint §5)."""
    now = now or timezone.now()
    sale = reservation.sale
    return (
        reservation.status == ReservationStatus.CONFIRMED
        and sale.status == SaleStatus.PUBLISHED
        and now <= cancel_deadline_at(sale)
    )


def release_available_at(reservation: Reservation) -> datetime:
    """Desde cuándo el vendedor puede liberar: max(starts_at, created_at) + RELEASE_LOCK."""
    anchor = max(reservation.sale.starts_at, reservation.created_at)
    return anchor + timedelta(minutes=settings.RELEASE_LOCK_MINUTES)


def can_release(reservation: Reservation, now: datetime | None = None) -> bool:
    """CONFIRMED, venta en fase ACTIVE y candado de 30 min cumplido (blueprint §5)."""
    now = now or timezone.now()
    return (
        reservation.status == ReservationStatus.CONFIRMED
        and sale_phase(reservation.sale, now) == SalePhase.ACTIVE
        and now >= release_available_at(reservation)
    )


def seller_contact_visible(reservation: Reservation) -> bool:
    """El teléfono del vendedor solo se muestra mientras la reserva está CONFIRMED (LOPDP)."""
    return reservation.status == ReservationStatus.CONFIRMED


# --- Consultas -------------------------------------------------------------------------------


def review_ineligibility_reason(reservation: Reservation, now: datetime) -> str | None:
    """Motivo por el que el comprador no puede reseñar la reserva (None si puede).

    Función pura sobre las anotaciones `has_review` y `last_seller_review_at` que añade
    list_buyer_reservations / get_buyer_reservation: no consulta la base de datos.
    """
    # Import diferido: apps.reviews depende de apps.reservations; un import de módulo aquí
    # crearía una dependencia circular entre apps.
    from apps.reviews import selectors as review_selectors

    return review_selectors.review_ineligibility_reason(
        status=reservation.status,
        has_review=reservation.has_review,
        last_seller_review_at=reservation.last_seller_review_at,
        now=now,
    )


def can_review(reservation: Reservation, now: datetime) -> bool:
    return review_ineligibility_reason(reservation, now) is None


def seller_owns_sale(seller_profile, sale_id: uuid.UUID) -> bool:
    return ScheduledSale.objects.filter(pk=sale_id, seller=seller_profile).exists()


def _ordered_items() -> Prefetch:
    return Prefetch("items", queryset=ReservationItem.objects.order_by("created_at", "id"))


def _review_annotations() -> dict:
    """Elegibilidad de reseña en la MISMA consulta de reservas (cero N+1):
    - has_review: la reserva ya tiene reseña (1:1).
    - last_seller_review_at: última reseña del comprador a ese vendedor, ocultas incluidas
      (cooldown REVIEW_SELLER_COOLDOWN_DAYS). No depende de `now`: el corte se aplica en la
      función pura, así el queryset sigue siendo de solo lectura e independiente del reloj."""
    from apps.reviews.models import Review  # import diferido (ver review_ineligibility_reason)

    return {
        "has_review": Exists(Review.objects.filter(reservation_id=OuterRef("pk"))),
        "last_seller_review_at": Subquery(
            Review.objects.filter(
                buyer_id=OuterRef("buyer_id"), seller_id=OuterRef("sale__seller_id")
            )
            .order_by("-created_at")
            .values("created_at")[:1]
        ),
    }


def list_buyer_reservations(buyer) -> QuerySet[Reservation]:
    """Reservas del comprador, de la más reciente a la más antigua, sin N+1 (incluye la
    elegibilidad de reseña anotada)."""
    return (
        Reservation.objects.filter(buyer=buyer)
        .select_related("sale__seller")
        .annotate(**_review_annotations())
        .prefetch_related(_ordered_items())
        .order_by("-created_at", "-id")
    )


def get_buyer_reservation(buyer, reservation_id: uuid.UUID) -> Reservation | None:
    """Detalle SOLO si la reserva es del comprador; si no, None (la vista responde 404)."""
    return list_buyer_reservations(buyer).filter(pk=reservation_id).first()


def list_sale_reservations_for_seller(seller_profile, sale_id: uuid.UUID) -> QuerySet[Reservation]:
    """Reservas de una venta del vendedor dueño (orden de llegada), sin N+1."""
    return (
        Reservation.objects.filter(sale_id=sale_id, sale__seller=seller_profile)
        .select_related("sale", "buyer")
        .prefetch_related(_ordered_items())
        .order_by("created_at", "id")
    )


def get_seller_reservation(seller_profile, reservation_id: uuid.UUID) -> Reservation | None:
    return (
        Reservation.objects.filter(pk=reservation_id, sale__seller=seller_profile)
        .select_related("sale", "buyer")
        .prefetch_related(_ordered_items())
        .first()
    )
