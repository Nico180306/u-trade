"""Servicios de penalizaciones sobre PostgreSQL 16: materialize_no_shows, disputas y void_strike."""

from contextlib import contextmanager
from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.core.models import AuditLog
from apps.penalties import selectors, services
from apps.penalties.models import (
    DisputeStatus,
    NoShowDispute,
    SuspensionCreatedBy,
    UserPenaltyStrike,
    UserSuspension,
)
from apps.penalties.tests.conftest import closed_sale_times
from apps.reservations.models import ReservationStatus

pytestmark = pytest.mark.django_db


# --- Helpers ---------------------------------------------------------------------------------


@pytest.fixture
def overdue(seller_profile, make_sale, make_item, make_reservation):
    """Crea una reserva CONFIRMED (u otro estado) en una venta que terminó hace N minutos."""

    def _make(user, *, ended_minutes_ago: int = 121, qty: int = 1, **fields):
        sale = make_sale(seller_profile, **closed_sale_times(ended_minutes_ago=ended_minutes_ago))
        item = make_item(sale)
        return make_reservation(sale, user, [(item, qty)], **fields)

    return _make


def run(user=None, **kwargs) -> dict:
    return services.materialize_no_shows(user_id=user.pk if user else None, **kwargs)


def backdate(model, pk, **fields) -> None:
    model.objects.filter(pk=pk).update(**fields)


def strikes_of(user):
    return UserPenaltyStrike.objects.filter(user=user).order_by("created_at", "id")


def suspensions_of(user):
    return UserSuspension.objects.filter(user=user).order_by("starts_at", "id")


@contextmanager
def raises(code: str, status_code: int | None = None):
    """Espera un DomainError con `code` (y `status_code` si se indica)."""
    with pytest.raises(DomainError) as info:
        yield info
    assert info.value.code == code, info.value.code
    if status_code is not None:
        assert info.value.status_code == status_code


def ago(**delta):
    return timezone.now() - timedelta(**delta)


# --- Ventana exacta de conciliación ----------------------------------------------------------


def test_reservation_119_minutes_after_end_is_not_materialized(buyer, overdue):
    reservation = overdue(buyer, ended_minutes_ago=119)

    assert run() == {"materialized": 0, "strikes_created": 0, "suspensions_created": 0, "failed": 0}
    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED
    assert not strikes_of(buyer).exists()


def test_reservation_121_minutes_after_end_becomes_no_show_without_restoring_stock(
    buyer, overdue, django_capture_on_commit_callbacks
):
    reservation = overdue(buyer, ended_minutes_ago=121, qty=3)
    item = reservation.items.get().sale_item

    with django_capture_on_commit_callbacks(execute=True):
        summary = run()

    assert summary == {
        "materialized": 1,
        "strikes_created": 1,
        "suspensions_created": 0,
        "failed": 0,
    }
    reservation.refresh_from_db()
    item.refresh_from_db()
    assert reservation.status == ReservationStatus.NO_SHOW
    assert reservation.cancelled_at is None
    assert item.available_stock == item.initial_stock - 3  # jamás se restaura
    strike = strikes_of(buyer).get()
    assert strike.reservation_id == reservation.id
    assert strike.consumed_at is None and strike.voided_at is None
    assert len(mail.outbox) == 1
    assert reservation.public_code in mail.outbox[0].subject


def test_only_confirmed_reservations_of_published_sales_are_materialized(buyer, overdue):
    delivered = overdue(buyer, status=ReservationStatus.DELIVERED, delivered_at=ago(hours=3))
    cancelled = overdue(
        buyer, status=ReservationStatus.CANCELLED_BY_BUYER, cancelled_at=ago(hours=4)
    )

    assert run()["materialized"] == 0
    delivered.refresh_from_db()
    cancelled.refresh_from_db()
    assert delivered.status == ReservationStatus.DELIVERED
    assert cancelled.status == ReservationStatus.CANCELLED_BY_BUYER


def test_materialization_is_idempotent(buyer, overdue):
    overdue(buyer)
    assert run()["strikes_created"] == 1
    assert run() == {"materialized": 0, "strikes_created": 0, "suspensions_created": 0, "failed": 0}
    assert run(buyer) == {
        "materialized": 0,
        "strikes_created": 0,
        "suspensions_created": 0,
        "failed": 0,
    }
    assert strikes_of(buyer).count() == 1


def test_audit_log_uses_system_actor(buyer, overdue):
    reservation = overdue(buyer)
    overdue(buyer)
    run()

    logs = AuditLog.objects.filter(
        action__in=["NO_SHOW_MATERIALIZED", "STRIKE_ISSUED", "USER_SUSPENDED"]
    )
    assert sorted(logs.values_list("action", flat=True)) == sorted(
        ["NO_SHOW_MATERIALIZED"] * 2 + ["STRIKE_ISSUED"] * 2 + ["USER_SUSPENDED"]
    )
    assert set(logs.values_list("actor", flat=True)) == {None}
    assert logs.filter(entity_id=reservation.id, action="NO_SHOW_MATERIALIZED").exists()


def test_user_scoped_run_only_touches_that_buyer(buyer, other_buyer, overdue):
    mine = overdue(buyer)
    theirs = overdue(other_buyer)

    assert run(buyer)["materialized"] == 1
    mine.refresh_from_db()
    theirs.refresh_from_db()
    assert mine.status == ReservationStatus.NO_SHOW
    assert theirs.status == ReservationStatus.CONFIRMED


def test_global_run_processes_every_buyer(buyer, other_buyer, overdue):
    overdue(buyer)
    overdue(buyer)
    overdue(other_buyer)

    assert run() == {"materialized": 3, "strikes_created": 3, "suspensions_created": 1, "failed": 0}
    assert suspensions_of(buyer).count() == 1
    assert not suspensions_of(other_buyer).exists()


def test_overdue_buyer_ids_are_ascending(buyer, other_buyer, overdue):
    overdue(buyer)
    overdue(other_buyer)
    ids = selectors.overdue_buyer_ids(timezone.now())
    assert ids == sorted([buyer.pk, other_buyer.pk])


def test_notify_false_writes_audit_but_sends_no_email(
    buyer, overdue, django_capture_on_commit_callbacks
):
    overdue(buyer)
    overdue(buyer)

    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        summary = run(buyer, notify=False)

    assert summary["suspensions_created"] == 1
    assert callbacks == [] and mail.outbox == []
    assert AuditLog.objects.filter(action="USER_SUSPENDED").count() == 1


# --- Regla 2 strikes / 30 días → 7 días ------------------------------------------------------


def test_single_strike_does_not_suspend(buyer, overdue):
    overdue(buyer)
    run()
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) is None


def test_second_strike_within_window_suspends_seven_days(
    buyer, overdue, django_capture_on_commit_callbacks
):
    overdue(buyer)
    run()
    overdue(buyer)

    with django_capture_on_commit_callbacks(execute=True):
        before = timezone.now()
        summary = run()
        after = timezone.now()

    assert summary["suspensions_created"] == 1
    suspension = suspensions_of(buyer).get()
    assert before <= suspension.starts_at <= after
    assert suspension.ends_at - suspension.starts_at == timedelta(days=7)
    assert suspension.created_by == SuspensionCreatedBy.SYSTEM
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) == suspension
    strikes = list(strikes_of(buyer))
    assert all(s.suspension_id == suspension.id and s.consumed_at for s in strikes)
    assert [m.subject for m in mail.outbox][-1] == "U-Trade: tu cuenta fue suspendida para reservar"


def test_strike_older_than_window_does_not_count(buyer, overdue):
    overdue(buyer)
    run()
    old = strikes_of(buyer).get()
    backdate(UserPenaltyStrike, old.pk, created_at=ago(days=31))
    overdue(buyer)

    assert run()["suspensions_created"] == 0
    assert not suspensions_of(buyer).exists()


def test_voided_strike_does_not_count(buyer, admin_user, overdue):
    overdue(buyer)
    run()
    services.void_strike(strikes_of(buyer).get().pk, admin_user=admin_user, void_reason="Error.")
    overdue(buyer)

    assert run()["suspensions_created"] == 0


def test_expired_suspension_is_not_recreated_with_the_same_strikes(buyer, overdue):
    """Añadido C: los strikes consumidos no vuelven a contar aunque sigan dentro de 30 días."""
    overdue(buyer)
    overdue(buyer)
    run()
    first = suspensions_of(buyer).get()
    UserSuspension.objects.filter(pk=first.pk).update(starts_at=ago(days=8), ends_at=ago(days=1))
    UserPenaltyStrike.objects.filter(user=buyer).update(created_at=ago(days=8))
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) is None

    assert run() == {"materialized": 0, "strikes_created": 0, "suspensions_created": 0, "failed": 0}
    assert run(buyer)["suspensions_created"] == 0
    assert suspensions_of(buyer).count() == 1
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) is None


def test_four_strikes_chain_two_suspensions(buyer, overdue):
    for _ in range(4):
        overdue(buyer)

    assert run()["suspensions_created"] == 2
    first, second = suspensions_of(buyer)
    assert second.starts_at == first.ends_at
    assert second.ends_at - second.starts_at == timedelta(days=7)
    # Los 2 más antiguos consumen la primera suspensión.
    strikes = list(strikes_of(buyer))
    assert {s.suspension_id for s in strikes[:2]} == {first.id}
    assert {s.suspension_id for s in strikes[2:]} == {second.id}


def test_new_suspension_starts_when_current_one_ends(buyer, overdue):
    overdue(buyer)
    overdue(buyer)
    run()
    current = suspensions_of(buyer).get()
    overdue(buyer)
    overdue(buyer)

    run()
    later = suspensions_of(buyer).last()
    assert later.starts_at == current.ends_at


def test_user_scoped_run_evaluates_even_without_new_reservations(buyer, make_strike):
    """Dos strikes válidos sin consumir (sin reservas nuevas) se evalúan en el camino lazy."""
    make_strike(buyer)
    make_strike(buyer)
    assert run(buyer)["suspensions_created"] == 1


# --- Disputas --------------------------------------------------------------------------------


@pytest.fixture
def strike(buyer, overdue):
    overdue(buyer)
    run()
    return strikes_of(buyer).get()


def test_create_dispute_within_window(buyer, strike, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        dispute = services.create_noshow_dispute(buyer, strike.pk, reason="  Sí retiré.  ")

    assert dispute.status == DisputeStatus.OPEN
    assert dispute.reason == "Sí retiré."
    assert dispute.strike_id == strike.pk
    log = AuditLog.objects.get(action="NO_SHOW_DISPUTED")
    assert log.actor_id == buyer.pk and log.entity_id == dispute.id
    assert mail.outbox[-1].subject.startswith("U-Trade: recibimos tu disputa")


@pytest.mark.parametrize("reason", ["", "   ", None, 5])
def test_dispute_reason_is_required(buyer, strike, reason):
    with raises("VALIDATION_ERROR", 400):
        services.create_noshow_dispute(buyer, strike.pk, reason=reason)


def test_dispute_reason_of_1001_characters_is_rejected(buyer, strike):
    with raises("VALIDATION_ERROR", 400) as info:
        services.create_noshow_dispute(buyer, strike.pk, reason="x" * 1001)
    assert "reason" in info.value.details
    assert not NoShowDispute.objects.exists()


def test_dispute_reason_of_1000_characters_is_accepted(buyer, strike):
    dispute = services.create_noshow_dispute(buyer, strike.pk, reason="x" * 1000)
    assert len(dispute.reason) == 1000


def test_cannot_dispute_someone_elses_strike(other_buyer, strike):
    with raises("NOT_FOUND", 404):
        services.create_noshow_dispute(other_buyer, strike.pk, reason="No es mío.")


def test_dispute_with_invalid_id_is_not_found(buyer):
    with raises("NOT_FOUND", 404):
        services.create_noshow_dispute(buyer, "no-es-uuid", reason="x")


def test_cannot_dispute_a_voided_strike(buyer, admin_user, strike):
    services.void_strike(strike.pk, admin_user=admin_user, void_reason="Error del vendedor.")
    with raises("STRIKE_VOIDED", 409):
        services.create_noshow_dispute(buyer, strike.pk, reason="x")


def test_cannot_dispute_twice(buyer, strike):
    services.create_noshow_dispute(buyer, strike.pk, reason="Primera.")
    with raises("DISPUTE_ALREADY_EXISTS", 409):
        services.create_noshow_dispute(buyer, strike.pk, reason="Segunda.")


def test_dispute_just_before_deadline_is_accepted(buyer, strike):
    backdate(UserPenaltyStrike, strike.pk, created_at=ago(hours=71, minutes=59))
    assert services.create_noshow_dispute(buyer, strike.pk, reason="x").status == "OPEN"


def test_dispute_after_72_hours_is_rejected(buyer, strike):
    backdate(UserPenaltyStrike, strike.pk, created_at=ago(hours=72, minutes=1))
    strike.refresh_from_db()
    with raises("DISPUTE_WINDOW_CLOSED", 409) as info:
        services.create_noshow_dispute(buyer, strike.pk, reason="Tarde.")
    assert info.value.details["dispute_deadline_at"] == selectors.dispute_deadline_at(strike)


def test_dispute_materializes_pending_no_shows_even_when_it_fails(buyer, overdue):
    pending = overdue(buyer)
    with raises("NOT_FOUND", 404):
        services.create_noshow_dispute(buyer, pending.pk, reason="id de reserva, no de strike")
    pending.refresh_from_db()
    assert pending.status == ReservationStatus.NO_SHOW
    assert strikes_of(buyer).count() == 1


# --- void_strike -----------------------------------------------------------------------------


def _suspended_pair(buyer, overdue, *, extra: int = 0):
    """A y B consumidos por S1 (más `extra` strikes posteriores sin consumir)."""
    overdue(buyer)
    overdue(buyer)
    run()
    for _ in range(extra):
        overdue(buyer)
    run()
    first, second, *rest = strikes_of(buyer)
    return first, second, rest, suspensions_of(buyer).get()


def test_void_with_third_strike_recreates_suspension_with_same_window(buyer, admin_user, overdue):
    """Caso (1): A, B en S1 y C vigente → anular A levanta S1 y crea S2 con las mismas fechas
    consumiendo B y C; el usuario sigue suspendido."""
    a, b, (c,), s1 = _suspended_pair(buyer, overdue, extra=1)
    assert c.consumed_at is None

    services.void_strike(a.pk, admin_user=admin_user, void_reason="Disputa aprobada.")

    s1.refresh_from_db()
    assert s1.lifted_at is not None and s1.lifted_by == admin_user
    s2 = suspensions_of(buyer).exclude(pk=s1.pk).get()
    assert (s2.starts_at, s2.ends_at) == (s1.starts_at, s1.ends_at)
    assert s2.created_by == SuspensionCreatedBy.SYSTEM
    b.refresh_from_db()
    c.refresh_from_db()
    assert b.suspension_id == s2.id and c.suspension_id == s2.id
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) == s2
    actions = list(
        AuditLog.objects.filter(actor=admin_user).order_by("created_at").values_list("action")
    )
    assert [a for (a,) in actions] == ["STRIKE_VOIDED", "SUSPENSION_LIFTED", "USER_SUSPENDED"]


def test_void_without_third_strike_lifts_and_restores_sibling(
    buyer, admin_user, overdue, django_capture_on_commit_callbacks
):
    """Caso (2): sin C, anular A levanta S1, restaura B y el usuario queda libre."""
    a, b, _, s1 = _suspended_pair(buyer, overdue)

    with django_capture_on_commit_callbacks(execute=True):
        voided = services.void_strike(a.pk, admin_user=admin_user, void_reason="Error.")

    assert voided.voided_at is not None and voided.voided_by == admin_user
    assert voided.void_reason == "Error."
    s1.refresh_from_db()
    b.refresh_from_db()
    assert s1.lifted_at is not None and s1.lift_reason == "Error."
    assert b.consumed_at is None and b.suspension_id is None
    assert suspensions_of(buyer).count() == 1
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) is None
    assert "No tienes ninguna suspensión activa" in mail.outbox[-1].body


def test_void_of_strike_whose_suspension_ended_creates_nothing(buyer, admin_user, overdue):
    a, b, _, s1 = _suspended_pair(buyer, overdue)
    UserSuspension.objects.filter(pk=s1.pk).update(starts_at=ago(days=8), ends_at=ago(days=1))

    services.void_strike(a.pk, admin_user=admin_user, void_reason="Tarde pero justo.")

    s1.refresh_from_db()
    b.refresh_from_db()
    assert s1.lifted_at is None
    assert b.suspension_id == s1.id  # el hermano sigue consumido: nada retroactivo
    assert suspensions_of(buyer).count() == 1


def test_void_of_unconsumed_strike_only_voids_it(buyer, admin_user, strike):
    services.void_strike(strike.pk, admin_user=admin_user, void_reason="Error.")
    strike.refresh_from_db()
    assert strike.voided_at is not None and strike.suspension_id is None
    assert not UserSuspension.objects.exists()


def test_void_twice_is_conflict(admin_user, strike):
    services.void_strike(strike.pk, admin_user=admin_user, void_reason="Error.")
    with raises("STRIKE_ALREADY_VOIDED", 409):
        services.void_strike(strike.pk, admin_user=admin_user, void_reason="Otra vez.")


@pytest.mark.parametrize("reason", ["", "  ", None])
def test_void_requires_reason(admin_user, strike, reason):
    with raises("VOID_REASON_REQUIRED", 400):
        services.void_strike(strike.pk, admin_user=admin_user, void_reason=reason)


def test_void_reason_max_length(admin_user, strike):
    with raises("VALIDATION_ERROR", 400):
        services.void_strike(strike.pk, admin_user=admin_user, void_reason="x" * 501)


def test_void_unknown_strike_is_not_found(admin_user, db):
    with raises("NOT_FOUND", 404):
        services.void_strike(
            "00000000-0000-4000-8000-000000000000", admin_user=admin_user, void_reason="x"
        )


# --- resolve_noshow_dispute ------------------------------------------------------------------


@pytest.fixture
def suspended_dispute(buyer, overdue):
    a, b, _, s1 = _suspended_pair(buyer, overdue)
    dispute = services.create_noshow_dispute(buyer, a.pk, reason="Sí retiré.")
    return dispute, a, b, s1


def test_approve_dispute_voids_strike_and_lifts_suspension(
    buyer, admin_user, suspended_dispute, django_capture_on_commit_callbacks
):
    dispute, a, b, s1 = suspended_dispute

    with django_capture_on_commit_callbacks(execute=True):
        resolved = services.resolve_noshow_dispute(
            dispute.pk, admin_user=admin_user, decision="APPROVED", resolution_note="Verificado."
        )

    assert resolved.status == DisputeStatus.APPROVED
    assert resolved.resolved_by == admin_user and resolved.resolved_at
    a.refresh_from_db()
    s1.refresh_from_db()
    b.refresh_from_db()
    assert a.voided_at and a.void_reason == "Verificado."
    assert s1.lifted_at is not None
    assert b.consumed_at is None
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) is None
    assert "fue aprobada" in mail.outbox[-1].body
    assert AuditLog.objects.filter(action="NO_SHOW_DISPUTE_RESOLVED", actor=admin_user).exists()


def test_reject_dispute_keeps_strike_and_suspension(
    buyer, admin_user, suspended_dispute, django_capture_on_commit_callbacks
):
    dispute, a, b, s1 = suspended_dispute

    with django_capture_on_commit_callbacks(execute=True):
        resolved = services.resolve_noshow_dispute(
            dispute.pk, admin_user=admin_user, decision="REJECTED", resolution_note="Sin pruebas."
        )

    assert resolved.status == DisputeStatus.REJECTED
    a.refresh_from_db()
    s1.refresh_from_db()
    assert a.voided_at is None and a.suspension_id == s1.id
    assert s1.lifted_at is None
    assert selectors.get_active_suspension(buyer.pk, timezone.now()) == s1
    assert "fue rechazada" in mail.outbox[-1].body
    assert "suspensión de reservas activa" in mail.outbox[-1].body


def test_resolving_twice_is_conflict(admin_user, suspended_dispute):
    dispute = suspended_dispute[0]
    services.resolve_noshow_dispute(
        dispute.pk, admin_user=admin_user, decision="REJECTED", resolution_note="No."
    )
    with raises("DISPUTE_NOT_OPEN", 409):
        services.resolve_noshow_dispute(
            dispute.pk, admin_user=admin_user, decision="APPROVED", resolution_note="Sí."
        )


@pytest.mark.parametrize("note", ["", "   ", None])
def test_resolution_note_is_required(admin_user, suspended_dispute, note):
    with raises("RESOLUTION_NOTE_REQUIRED", 400):
        services.resolve_noshow_dispute(
            suspended_dispute[0].pk,
            admin_user=admin_user,
            decision="APPROVED",
            resolution_note=note,
        )


def test_invalid_decision_is_rejected(admin_user, suspended_dispute):
    with raises("VALIDATION_ERROR", 400):
        services.resolve_noshow_dispute(
            suspended_dispute[0].pk, admin_user=admin_user, decision="OPEN", resolution_note="x"
        )


def test_approving_dispute_of_already_voided_strike_just_resolves_it(admin_user, suspended_dispute):
    dispute, a, *_ = suspended_dispute
    services.void_strike(a.pk, admin_user=admin_user, void_reason="Anulado antes.")

    resolved = services.resolve_noshow_dispute(
        dispute.pk, admin_user=admin_user, decision="APPROVED", resolution_note="Ok."
    )
    assert resolved.status == DisputeStatus.APPROVED
    a.refresh_from_db()
    assert a.void_reason == "Anulado antes."


def test_resolve_unknown_dispute_is_not_found(admin_user, db):
    with raises("NOT_FOUND", 404):
        services.resolve_noshow_dispute(
            "00000000-0000-4000-8000-000000000000",
            admin_user=admin_user,
            decision="APPROVED",
            resolution_note="x",
        )


# --- Cron: aislamiento de fallos por comprador -----------------------------------------------


def test_global_run_isolates_unexpected_failure_of_one_buyer(
    buyer, other_buyer, overdue, monkeypatch, caplog
):
    failing = overdue(buyer)
    overdue(buyer)
    healthy = overdue(other_buyer)
    real = services.materialize_for_locked_user

    def explode_for_buyer(user, now, **kwargs):
        summary = real(user, now, **kwargs)  # escribe y DESPUÉS falla: debe revertirse todo
        if user.pk == buyer.pk:
            raise RuntimeError("fallo inesperado")
        return summary

    monkeypatch.setattr(services, "materialize_for_locked_user", explode_for_buyer)

    with caplog.at_level("ERROR", logger="apps.penalties.services"):
        summary = run()

    assert summary == {
        "materialized": 1,
        "strikes_created": 1,
        "suspensions_created": 0,
        "failed": 1,
    }
    failing.refresh_from_db()
    healthy.refresh_from_db()
    assert failing.status == ReservationStatus.CONFIRMED  # rollback de su transacción
    assert not strikes_of(buyer).exists() and not suspensions_of(buyer).exists()
    assert healthy.status == ReservationStatus.NO_SHOW
    assert strikes_of(other_buyer).count() == 1

    (record,) = [r for r in caplog.records if r.name == "apps.penalties.services"]
    assert record.exc_info and record.user_id == str(buyer.pk)
    logged = record.getMessage() + str(record.__dict__)
    assert buyer.email not in logged and buyer.full_name not in logged


def test_user_scoped_run_propagates_unexpected_errors(buyer, overdue, monkeypatch):
    overdue(buyer)

    def explode(user, now, **kwargs):
        raise RuntimeError("fallo inesperado")

    monkeypatch.setattr(services, "materialize_for_locked_user", explode)
    with pytest.raises(RuntimeError):
        run(buyer)
