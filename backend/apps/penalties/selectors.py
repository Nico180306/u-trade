"""Consultas de solo lectura del motor de penalizaciones (Regla 1). Nunca escriben.

Definiciones derivadas (blueprint §3 y §5), siempre respecto de un `now` explícito:

- Reserva vencida: CONFIRMED en venta PUBLISHED en fase CLOSED, es decir
  `now >= ends_at + RECONCILIATION_WINDOW_HOURS` (misma frontera que sales.selectors.sale_phase).
- Strike válido: `voided_at IS NULL` y `created_at > now - STRIKE_WINDOW_DAYS`. Solo los válidos
  NO consumidos cuentan para una nueva suspensión.
- Suspensión activa: `lifted_at IS NULL` y `starts_at <= now < ends_at`. Una suspensión
  encadenada (empieza cuando termina otra) está pendiente hasta su `starts_at`.
"""

import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.db.models import Max, QuerySet

from apps.penalties.models import UserPenaltyStrike, UserSuspension
from apps.reservations.models import Reservation, ReservationStatus
from apps.sales.models import SaleStatus
from apps.sales.selectors import reconciliation_window


def strike_window_start(now: datetime) -> datetime:
    return now - timedelta(days=settings.STRIKE_WINDOW_DAYS)


def dispute_deadline_at(strike: UserPenaltyStrike) -> datetime:
    return strike.created_at + timedelta(hours=settings.DISPUTE_WINDOW_HOURS)


# --- Reservas vencidas -----------------------------------------------------------------------


def overdue_reservations(now: datetime, *, user_id: uuid.UUID | None = None) -> QuerySet:
    """Reservas CONFIRMED cuya venta PUBLISHED está CLOSED (elegibles para NO_SHOW)."""
    qs = Reservation.objects.filter(
        status=ReservationStatus.CONFIRMED,
        sale__status=SaleStatus.PUBLISHED,
        sale__ends_at__lte=now - reconciliation_window(),
    )
    if user_id is not None:
        qs = qs.filter(buyer_id=user_id)
    return qs


def overdue_buyer_ids(now: datetime) -> list[uuid.UUID]:
    """Compradores con reservas vencidas, por id ascendente (orden global de locks de User)."""
    return list(
        overdue_reservations(now).order_by("buyer_id").values_list("buyer_id", flat=True).distinct()
    )


# --- Strikes ---------------------------------------------------------------------------------


def valid_strikes(user_id: uuid.UUID, now: datetime) -> QuerySet:
    return UserPenaltyStrike.objects.filter(
        user_id=user_id, voided_at__isnull=True, created_at__gt=strike_window_start(now)
    )


def valid_unconsumed_strikes(user_id: uuid.UUID, now: datetime) -> QuerySet:
    """Strikes que cuentan para una nueva suspensión, del más antiguo al más reciente."""
    return valid_strikes(user_id, now).filter(consumed_at__isnull=True).order_by("created_at", "id")


# --- Suspensiones ----------------------------------------------------------------------------


def active_suspensions(user_id: uuid.UUID, now: datetime) -> QuerySet:
    return UserSuspension.objects.filter(
        user_id=user_id, lifted_at__isnull=True, starts_at__lte=now, ends_at__gt=now
    )


def get_active_suspension(user_id: uuid.UUID, now: datetime) -> UserSuspension | None:
    """La suspensión activa que termina más tarde (o None)."""
    return active_suspensions(user_id, now).order_by("-ends_at", "id").first()


def latest_suspension_end(user_id: uuid.UUID, now: datetime) -> datetime | None:
    """Fin más tardío entre las suspensiones no levantadas que aún no terminaron (activas o
    encadenadas a futuro). Una nueva suspensión empieza en max(now, este valor)."""
    return UserSuspension.objects.filter(
        user_id=user_id, lifted_at__isnull=True, ends_at__gt=now
    ).aggregate(latest=Max("ends_at"))["latest"]
