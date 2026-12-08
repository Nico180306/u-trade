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


# --- Derivados puros (sin base de datos) para GET /api/v1/penalties/me/ ----------------------


def is_strike_valid(strike: UserPenaltyStrike, now: datetime) -> bool:
    return strike.voided_at is None and strike.created_at > strike_window_start(now)


def is_suspension_active(suspension: UserSuspension, now: datetime) -> bool:
    return suspension.lifted_at is None and suspension.starts_at <= now < suspension.ends_at


def has_dispute(strike: UserPenaltyStrike) -> bool:
    """Usa la relación ya cargada con select_related("dispute"): no consulta si se precargó."""
    try:
        return strike.dispute is not None
    except UserPenaltyStrike.dispute.RelatedObjectDoesNotExist:
        return False


def can_dispute(strike: UserPenaltyStrike, now: datetime) -> bool:
    return (
        strike.voided_at is None and not has_dispute(strike) and now <= dispute_deadline_at(strike)
    )


def penalties_overview(user, now: datetime) -> dict:
    """Todo lo que muestra GET /api/v1/penalties/me/ en un número fijo de consultas (3).

    Solo lectura: las ausencias pendientes (CONFIRMED en ventas CLOSED aún sin materializar) se
    PROYECTAN, nunca se materializan aquí (Regla 2).
    """
    strikes = list(
        UserPenaltyStrike.objects.filter(user=user)
        .select_related("reservation__sale__seller", "dispute")
        .order_by("-created_at", "-id")
    )
    suspensions = list(UserSuspension.objects.filter(user=user).order_by("-starts_at", "-id"))
    pending = list(
        overdue_reservations(now, user_id=user.pk)
        .select_related("sale__seller")
        .order_by("sale__ends_at", "id")
    )
    valid = [strike for strike in strikes if is_strike_valid(strike, now)]
    toward_suspension = [strike for strike in valid if strike.consumed_at is None]
    active = [suspension for suspension in suspensions if is_suspension_active(suspension, now)]
    projected = len(toward_suspension) + len(pending)
    return {
        "server_time": now,
        "strike_threshold": settings.STRIKE_THRESHOLD,
        "strike_window_days": settings.STRIKE_WINDOW_DAYS,
        "suspension_days": settings.SUSPENSION_DAYS,
        "dispute_window_hours": settings.DISPUTE_WINDOW_HOURS,
        "valid_strikes_count": len(valid),
        "strikes_toward_suspension": len(toward_suspension),
        "active_suspension": max(active, key=lambda s: s.ends_at) if active else None,
        "strikes": strikes,
        "suspensions": suspensions,
        "pending_no_shows": pending,
        "projected_strikes_toward_suspension": projected,
        "projected_new_suspension": projected >= settings.STRIKE_THRESHOLD,
    }
