"""Consultas de solo lectura y reglas puras de elegibilidad de reseñas (sin escrituras).

La elegibilidad se calcula aquí una sola vez y la usan tanto el servicio (bajo lock, para decidir)
como los serializers de reservas (para informar `can_review` / `review_ineligibility_reason`).
"""

import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.db import models

from apps.reservations.models import ReservationStatus
from apps.reviews.models import Review


class ReviewIneligibilityReason(models.TextChoices):
    NOT_DELIVERED = "NOT_DELIVERED", "La reserva aún no fue entregada"
    ALREADY_REVIEWED = "ALREADY_REVIEWED", "La reserva ya tiene reseña"
    SELLER_COOLDOWN_30D = "SELLER_COOLDOWN_30D", "Vendedor reseñado en los últimos 30 días"


def cooldown_ends_at(last_review_at: datetime | None) -> datetime | None:
    """Fin del cooldown por par (comprador, vendedor); None si nunca lo reseñó."""
    if last_review_at is None:
        return None
    return last_review_at + timedelta(days=settings.REVIEW_SELLER_COOLDOWN_DAYS)


def in_seller_cooldown(last_review_at: datetime | None, now: datetime) -> bool:
    """True si la última reseña del par tiene menos de REVIEW_SELLER_COOLDOWN_DAYS.

    Equivale a `created_at > now - 30 días`. Las reseñas ocultas cuentan: ocultar una reseña no
    habilita escribir otra al mismo vendedor.
    """
    ends_at = cooldown_ends_at(last_review_at)
    return ends_at is not None and now < ends_at


def review_ineligibility_reason(
    *,
    status: str,
    has_review: bool,
    last_seller_review_at: datetime | None,
    now: datetime,
) -> str | None:
    """Motivo por el que una reserva NO se puede reseñar, o None si se puede.

    Prioridad: NOT_DELIVERED → ALREADY_REVIEWED → SELLER_COOLDOWN_30D (la reseña propia de la
    reserva también cae dentro del cooldown; por eso ALREADY_REVIEWED va antes).
    """
    if status != ReservationStatus.DELIVERED:
        return ReviewIneligibilityReason.NOT_DELIVERED.value
    if has_review:
        return ReviewIneligibilityReason.ALREADY_REVIEWED.value
    if in_seller_cooldown(last_seller_review_at, now):
        return ReviewIneligibilityReason.SELLER_COOLDOWN_30D.value
    return None


def last_review_at(buyer_id: uuid.UUID, seller_id: uuid.UUID) -> datetime | None:
    """created_at de la reseña más reciente del par (ocultas incluidas). Usa
    idx_review_buyer_sel_crt."""
    return (
        Review.objects.filter(buyer_id=buyer_id, seller_id=seller_id)
        .order_by("-created_at")
        .values_list("created_at", flat=True)
        .first()
    )


# --- Listado público de reseñas de un vendedor -----------------------------------------------

UNKNOWN_BUYER_NAME = "Comprador"


def list_public_seller_reviews(seller_id: uuid.UUID):
    """Reseñas visibles (no ocultas) de un vendedor, de la más reciente a la más antigua.

    Un solo JOIN con el comprador (para el nombre visible y la insignia UISEK): cero N+1. Usa
    idx_review_seller_hid_crt. La vista valida antes que el vendedor exista y esté activo.
    """
    return (
        Review.objects.filter(seller_id=seller_id, hidden_at__isnull=True)
        .select_related("buyer")
        .order_by("-created_at", "-id")
    )


def buyer_display_name(buyer) -> str:
    """Nombre visible del autor de una reseña: solo el primer nombre (LOPDP).

    Un comprador anonimizado (cuenta eliminada) o desactivado aparece como "Usuario eliminado";
    sin nombre registrado, "Comprador". Nunca email, teléfono, apellidos ni ids.
    """
    from apps.accounts.services import ANONYMIZED_EMAIL_DOMAIN, ANONYMIZED_FULL_NAME

    if not buyer.is_active or buyer.email.endswith(f"@{ANONYMIZED_EMAIL_DOMAIN}"):
        return ANONYMIZED_FULL_NAME
    parts = (buyer.full_name or "").split()
    return parts[0] if parts else UNKNOWN_BUYER_NAME
