"""Casos de uso del motor de penalizaciones. Única capa de penalties que muta estado (Regla 1).

Locks (complementa la jerarquía global documentada en apps/reservations/services.py)
===================================================================================
::

    User (id asc) → ScheduledSale (id asc) → Reservation (id asc) → SaleItem (id asc)
    User(comprador) → UserPenaltyStrike → UserSuspension → NoShowDispute

- Toda mutación de strikes, suspensiones y disputas de un comprador ocurre con su User bloqueado
  FOR UPDATE: ese lock serializa la evaluación de suspensiones (dos transacciones jamás crean
  suspensiones paralelas con los mismos strikes). Los FOR UPDATE sobre filas de penalización son
  defensivos: nadie las bloquea sin tener antes el User.
- materialize_no_shows NO bloquea ScheduledSale: User FOR UPDATE → Reservation FOR UPDATE por id
  ascendente, re-validando `status` sobre la fila bloqueada. Saltar el nivel venta es seguro
  porque ninguna operación bloquea una Reservation y después espera una venta, y una venta CLOSED
  ya no admite cancel_sale, liberación ni cancelación del comprador.
- Inserts con FK a User toman FOR KEY SHARE sobre ese User. Por eso void_strike y
  resolve_noshow_dispute (que insertan/actualizan filas con `voided_by`, `lifted_by`,
  `resolved_by` y AuditLog(actor=admin)) bloquean primero los dos User por id ascendente: el admin
  en FOR KEY SHARE (compatible con los KEY SHARE tardíos de los servicios de sales si el admin es
  además vendedor) y el comprador FOR UPDATE. El cron audita con actor None (sistema).

Efectos externos: correos con transaction.on_commit() y valores ya capturados (Regla 3).
"""

import functools
import logging
import uuid
from datetime import datetime, timedelta
from typing import Literal

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import status

from apps.accounts.models import User
from apps.core.email import EmailService
from apps.core.exceptions import DomainError
from apps.core.services import record_audit
from apps.penalties import selectors
from apps.penalties.models import (
    DISPUTE_REASON_MAX_LENGTH,
    REASON_MAX_LENGTH,
    DisputeStatus,
    NoShowDispute,
    SuspensionCreatedBy,
    UserPenaltyStrike,
    UserSuspension,
)
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.services import lock_user_key_share

Decision = Literal["APPROVED", "REJECTED"]

logger = logging.getLogger(__name__)


def _empty_summary() -> dict[str, int]:
    return {"materialized": 0, "strikes_created": 0, "suspensions_created": 0, "failed": 0}


def _notify(send, /, **kwargs) -> None:
    transaction.on_commit(functools.partial(send, **kwargs))


def _validation_error(field: str, message: str) -> DomainError:
    return DomainError(
        "VALIDATION_ERROR", "Los datos enviados no son válidos.", details={field: [message]}
    )


def _clean_text(value, *, field: str, max_length: int, required_code: str | None = None) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        if required_code:
            raise DomainError(
                required_code, "Este campo es obligatorio.", details={field: ["Obligatorio."]}
            )
        raise _validation_error(field, "Este campo es obligatorio.")
    if len(text) > max_length:
        raise _validation_error(field, f"Máximo {max_length} caracteres.")
    return text


def _as_uuid(value) -> uuid.UUID | None:
    try:
        return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def _not_found(what: str) -> DomainError:
    return DomainError("NOT_FOUND", f"{what} no encontrada.", status_code=status.HTTP_404_NOT_FOUND)


def _lock_buyer(user_id) -> User:
    return User.objects.select_for_update().get(pk=user_id)


def _lock_admin_and_buyer(admin_user: User, buyer_id: uuid.UUID) -> User:
    """Bloquea admin (FOR KEY SHARE) y comprador (FOR UPDATE) por id ascendente."""
    buyer = None
    for user_id in sorted({admin_user.pk, buyer_id}):
        if user_id == buyer_id:
            buyer = _lock_buyer(user_id)
        else:
            lock_user_key_share(user_id)
    return buyer


# --- Evaluación de suspensiones (única implementación del bucle) -----------------------------


def _create_suspension(user: User, *, starts_at: datetime, ends_at: datetime) -> UserSuspension:
    return UserSuspension.objects.create(
        user=user, starts_at=starts_at, ends_at=ends_at, created_by=SuspensionCreatedBy.SYSTEM
    )


def _evaluate_suspensions(
    user: User,
    now: datetime,
    *,
    actor: User | None = None,
    inherit_window: tuple[datetime, datetime] | None = None,
) -> list[UserSuspension]:
    """Mientras haya >= STRIKE_THRESHOLD strikes válidos no consumidos, crea una suspensión que
    consume los STRIKE_THRESHOLD más antiguos (blueprint §5).

    starts_at = max(now, fin de la suspensión no levantada más tardía); ends_at = starts_at +
    SUSPENSION_DAYS. Con `inherit_window` (void_strike con la suspensión original aún vigente) la
    primera suspensión conserva esa ventana: ganar una disputa nunca alarga la suspensión.
    Exige el User bloqueado FOR UPDATE por el llamador.
    """
    threshold = settings.STRIKE_THRESHOLD
    created: list[UserSuspension] = []
    while True:
        strike_ids = list(
            selectors.valid_unconsumed_strikes(user.pk, now)
            .select_for_update()
            .values_list("id", flat=True)[:threshold]
        )
        if len(strike_ids) < threshold:
            return created
        if inherit_window is not None and not created:
            starts_at, ends_at = inherit_window
        else:
            starts_at = max(now, selectors.latest_suspension_end(user.pk, now) or now)
            ends_at = starts_at + timedelta(days=settings.SUSPENSION_DAYS)
        suspension = _create_suspension(user, starts_at=starts_at, ends_at=ends_at)
        UserPenaltyStrike.objects.filter(pk__in=strike_ids).update(
            consumed_at=now, suspension=suspension, updated_at=now
        )
        record_audit(
            actor=actor,
            action="USER_SUSPENDED",
            entity_type="UserSuspension",
            entity_id=suspension.id,
            metadata={
                "user_id": str(user.pk),
                "strike_ids": [str(strike_id) for strike_id in strike_ids],
                "starts_at": starts_at.isoformat(),
                "ends_at": ends_at.isoformat(),
            },
        )
        created.append(suspension)


# --- Materialización de NO_SHOW --------------------------------------------------------------


def materialize_for_locked_user(user: User, now: datetime, *, notify: bool = True) -> dict:
    """Materializa las ausencias de un comprador cuyo User YA está bloqueado FOR UPDATE.

    Idempotente: una reserva ya NO_SHOW no vuelve a procesarse y UNIQUE(reservation) respalda
    que jamás haya dos strikes por reserva. Nunca restaura stock (la venta ya cerró). Evalúa
    suspensiones siempre, aunque no haya reservas nuevas.
    """
    summary = _empty_summary()
    reservations = [
        reservation
        for reservation in selectors.overdue_reservations(now, user_id=user.pk)
        .select_for_update(of=("self",))
        .select_related("sale__seller")
        .order_by("id")
        if reservation.status == ReservationStatus.CONFIRMED  # re-validado sobre la fila bloqueada
    ]
    strikes: list[UserPenaltyStrike] = []
    if reservations:
        Reservation.objects.filter(pk__in=[r.pk for r in reservations]).update(
            status=ReservationStatus.NO_SHOW, updated_at=now
        )
        strikes = UserPenaltyStrike.objects.bulk_create(
            [UserPenaltyStrike(user=user, reservation=reservation) for reservation in reservations]
        )
        for reservation, strike in zip(reservations, strikes, strict=True):
            record_audit(
                actor=None,
                action="NO_SHOW_MATERIALIZED",
                entity_type="Reservation",
                entity_id=reservation.id,
                metadata={"sale_id": str(reservation.sale_id)},
            )
            record_audit(
                actor=None,
                action="STRIKE_ISSUED",
                entity_type="UserPenaltyStrike",
                entity_id=strike.id,
                metadata={"reservation_id": str(reservation.id), "user_id": str(user.pk)},
            )
    suspensions = _evaluate_suspensions(user, now)

    summary["materialized"] = len(reservations)
    summary["strikes_created"] = len(strikes)
    summary["suspensions_created"] = len(suspensions)

    if notify:
        for reservation, strike in zip(reservations, strikes, strict=True):
            _notify(
                EmailService.send_no_show_recorded,
                to_email=user.email,
                venture_name=reservation.sale.seller.venture_name,
                sale_title=reservation.sale.title,
                public_code=reservation.public_code,
                sale_ends_at=reservation.sale.ends_at,
                dispute_deadline_at=selectors.dispute_deadline_at(strike),
            )
        for suspension in suspensions:
            _notify(
                EmailService.send_user_suspended,
                to_email=user.email,
                starts_at=suspension.starts_at,
                ends_at=suspension.ends_at,
            )
    return summary


def materialize_no_shows(
    *, user_id: uuid.UUID | None = None, now: datetime | None = None, notify: bool = True
) -> dict[str, int]:
    """Pasa a NO_SHOW las reservas CONFIRMED de ventas CLOSED, emite strikes y suspensiones.

    - Con `user_id` (create_reservation, disputa, anonimización): una transacción para ese
      comprador.
    - Sin `user_id` (cron): compradores por id ascendente, UNA transacción corta por comprador
      (nunca una transacción gigante que retenga locks de todos). Un error inesperado con un
      comprador revierte solo su transacción, se registra (sin datos personales) y el barrido
      sigue con los demás; se cuenta en "failed".

    Devuelve {"materialized", "strikes_created", "suspensions_created", "failed"}. En el camino
    con `user_id` los errores se propagan al llamador.
    """
    now = now or timezone.now()
    if user_id is not None:
        with transaction.atomic():
            return materialize_for_locked_user(_lock_buyer(user_id), now, notify=notify)

    totals = _empty_summary()
    for uid in selectors.overdue_buyer_ids(now):
        try:
            with transaction.atomic():
                summary = materialize_for_locked_user(_lock_buyer(uid), now, notify=notify)
        except Exception:
            # La transacción de este comprador ya hizo rollback. Solo el id interno (UUID), nunca
            # email ni nombre (LOPDP).
            logger.exception(
                "materialize_no_shows falló para un comprador", extra={"user_id": str(uid)}
            )
            totals["failed"] += 1
            continue
        for key, value in summary.items():
            totals[key] += value
    return totals


# --- Disputas --------------------------------------------------------------------------------


def create_noshow_dispute(buyer: User, strike_id, *, reason) -> NoShowDispute:
    """Registra una disputa OPEN sobre un strike propio, dentro de DISPUTE_WINDOW_HOURS.

    Antes materializa las ausencias del comprador en su propia transacción (se confirma aunque
    la disputa falle) y la repite, idempotente, bajo el lock del User.
    """
    reason = _clean_text(reason, field="reason", max_length=DISPUTE_REASON_MAX_LENGTH)
    strike_uuid = _as_uuid(strike_id)
    if strike_uuid is None:
        raise _not_found("Ausencia")

    materialize_no_shows(user_id=buyer.pk)

    with transaction.atomic():
        locked_buyer = _lock_buyer(buyer.pk)
        now = timezone.now()
        materialize_for_locked_user(locked_buyer, now)
        strike = (
            UserPenaltyStrike.objects.select_for_update(of=("self",))
            .select_related("reservation")
            .filter(pk=strike_uuid, user=locked_buyer)
            .first()
        )
        if strike is None:
            raise _not_found("Ausencia")
        if strike.voided_at is not None:
            raise DomainError(
                "STRIKE_VOIDED",
                "Esta ausencia ya fue anulada; no hace falta disputarla.",
                status_code=status.HTTP_409_CONFLICT,
            )
        if NoShowDispute.objects.filter(strike=strike).exists():
            raise DomainError(
                "DISPUTE_ALREADY_EXISTS",
                "Ya registraste una disputa para esta ausencia.",
                status_code=status.HTTP_409_CONFLICT,
            )
        deadline = selectors.dispute_deadline_at(strike)
        if now > deadline:
            raise DomainError(
                "DISPUTE_WINDOW_CLOSED",
                f"El plazo de {settings.DISPUTE_WINDOW_HOURS} horas para disputar esta ausencia "
                "terminó.",
                status_code=status.HTTP_409_CONFLICT,
                details={"dispute_deadline_at": deadline},
            )

        dispute = NoShowDispute.objects.create(strike=strike, reason=reason)
        record_audit(
            actor=locked_buyer,
            action="NO_SHOW_DISPUTED",
            entity_type="NoShowDispute",
            entity_id=dispute.id,
            metadata={"strike_id": str(strike.id)},
        )
        _notify(
            EmailService.send_dispute_received,
            to_email=locked_buyer.email,
            public_code=strike.reservation.public_code,
        )
    return dispute


# --- Anulación de strikes (void_strike) ------------------------------------------------------


def _void_locked(
    strike: UserPenaltyStrike, buyer: User, *, admin_user: User, void_reason: str, now: datetime
) -> None:
    """Anula un strike ya bloqueado (con admin y comprador ya bloqueados). Blueprint §5:

    si su suspensión sigue vigente (no levantada y ends_at > now), la levanta, restaura el strike
    hermano no anulado (consumed_at = suspension = NULL) y re-evalúa con la misma función del
    bucle de materialize; la nueva suspensión, si procede, hereda la ventana de la levantada.
    """
    UserPenaltyStrike.objects.filter(pk=strike.pk).update(
        voided_at=now, voided_by=admin_user, void_reason=void_reason, updated_at=now
    )
    record_audit(
        actor=admin_user,
        action="STRIKE_VOIDED",
        entity_type="UserPenaltyStrike",
        entity_id=strike.id,
        metadata={"user_id": str(buyer.pk)},
    )
    if strike.suspension_id is None:
        return
    suspension = UserSuspension.objects.select_for_update().get(pk=strike.suspension_id)
    if suspension.lifted_at is not None or suspension.ends_at <= now:
        return  # ya terminó o se levantó: nada retroactivo

    UserSuspension.objects.filter(pk=suspension.pk).update(
        lifted_at=now, lifted_by=admin_user, lift_reason=void_reason, updated_at=now
    )
    UserPenaltyStrike.objects.filter(suspension=suspension, voided_at__isnull=True).exclude(
        pk=strike.pk
    ).update(consumed_at=None, suspension=None, updated_at=now)
    record_audit(
        actor=admin_user,
        action="SUSPENSION_LIFTED",
        entity_type="UserSuspension",
        entity_id=suspension.id,
        metadata={"user_id": str(buyer.pk), "strike_id": str(strike.id)},
    )
    _evaluate_suspensions(
        buyer,
        now,
        actor=admin_user,
        inherit_window=(suspension.starts_at, suspension.ends_at),
    )


def _suspended_until(user_id, now: datetime) -> datetime | None:
    active = selectors.get_active_suspension(user_id, now)
    return active.ends_at if active else None


def void_strike(strike_id, *, admin_user: User, void_reason) -> UserPenaltyStrike:
    """Acción de admin: anula un strike (y levanta su suspensión vigente, ver _void_locked)."""
    void_reason = _clean_text(
        void_reason,
        field="void_reason",
        max_length=REASON_MAX_LENGTH,
        required_code="VOID_REASON_REQUIRED",
    )
    strike_uuid = _as_uuid(strike_id)
    with transaction.atomic():
        buyer_id = (
            UserPenaltyStrike.objects.filter(pk=strike_uuid)
            .values_list("user_id", flat=True)
            .first()
            if strike_uuid
            else None
        )
        if buyer_id is None:
            raise _not_found("Ausencia")
        buyer = _lock_admin_and_buyer(admin_user, buyer_id)
        strike = (
            UserPenaltyStrike.objects.select_for_update(of=("self",))
            .select_related("reservation")
            .get(pk=strike_uuid)
        )
        if strike.voided_at is not None:
            raise DomainError(
                "STRIKE_ALREADY_VOIDED",
                "Esta ausencia ya estaba anulada.",
                status_code=status.HTTP_409_CONFLICT,
            )
        now = timezone.now()
        _void_locked(strike, buyer, admin_user=admin_user, void_reason=void_reason, now=now)
        _notify(
            EmailService.send_strike_voided,
            to_email=buyer.email,
            public_code=strike.reservation.public_code,
            void_reason=void_reason,
            suspended_until=_suspended_until(buyer.pk, now),
        )
    strike.refresh_from_db()
    return strike


def resolve_noshow_dispute(
    dispute_id, *, admin_user: User, decision: Decision, resolution_note
) -> NoShowDispute:
    """Acción de admin: APPROVED delega en la anulación del strike; REJECTED mantiene strike y
    suspensión. Solo disputas OPEN (si no, 409 DISPUTE_NOT_OPEN)."""
    if decision not in (DisputeStatus.APPROVED, DisputeStatus.REJECTED):
        raise _validation_error("decision", "Debe ser APPROVED o REJECTED.")
    resolution_note = _clean_text(
        resolution_note,
        field="resolution_note",
        max_length=REASON_MAX_LENGTH,
        required_code="RESOLUTION_NOTE_REQUIRED",
    )
    dispute_uuid = _as_uuid(dispute_id)
    with transaction.atomic():
        buyer_id = (
            NoShowDispute.objects.filter(pk=dispute_uuid)
            .values_list("strike__user_id", flat=True)
            .first()
            if dispute_uuid
            else None
        )
        if buyer_id is None:
            raise _not_found("Disputa")
        buyer = _lock_admin_and_buyer(admin_user, buyer_id)
        dispute = NoShowDispute.objects.select_for_update().get(pk=dispute_uuid)
        if dispute.status != DisputeStatus.OPEN:
            raise DomainError(
                "DISPUTE_NOT_OPEN",
                "Esta disputa ya fue resuelta.",
                status_code=status.HTTP_409_CONFLICT,
                details={"status": dispute.status},
            )
        strike = (
            UserPenaltyStrike.objects.select_for_update(of=("self",))
            .select_related("reservation")
            .get(pk=dispute.strike_id)
        )
        now = timezone.now()
        approved = decision == DisputeStatus.APPROVED
        if approved and strike.voided_at is None:
            _void_locked(strike, buyer, admin_user=admin_user, void_reason=resolution_note, now=now)

        dispute.status = decision
        dispute.resolved_at = now
        dispute.resolved_by = admin_user
        dispute.resolution_note = resolution_note
        dispute.save(
            update_fields=["status", "resolved_at", "resolved_by", "resolution_note", "updated_at"]
        )
        record_audit(
            actor=admin_user,
            action="NO_SHOW_DISPUTE_RESOLVED",
            entity_type="NoShowDispute",
            entity_id=dispute.id,
            metadata={"decision": decision, "strike_id": str(strike.id)},
        )
        _notify(
            EmailService.send_dispute_resolved,
            to_email=buyer.email,
            public_code=strike.reservation.public_code,
            approved=approved,
            resolution_note=resolution_note,
            suspended_until=_suspended_until(buyer.pk, now),
        )
    return dispute
