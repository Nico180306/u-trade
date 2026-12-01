"""Constraints de UserPenaltyStrike / UserSuspension / NoShowDispute y admin de solo lectura.

Cada CHECK rechaza el estado incoherente y cada transición legítima de los servicios (crear,
consumir, restaurar, anular, levantar, resolver) lo respeta.
"""

from contextlib import contextmanager
from datetime import timedelta

import pytest
from django.contrib.admin.sites import site
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import RequestFactory
from django.utils import timezone

from apps.penalties.models import (
    DisputeStatus,
    NoShowDispute,
    StrikeReason,
    SuspensionCreatedBy,
    UserPenaltyStrike,
    UserSuspension,
)

pytestmark = pytest.mark.django_db


@contextmanager
def _violates(name: str):
    """Espera IntegrityError por el constraint `name`, dentro de un savepoint."""
    with pytest.raises(IntegrityError) as exc:
        with transaction.atomic():
            yield
    assert exc.value.__cause__.diag.constraint_name == name


# --- Defaults --------------------------------------------------------------------------------


def test_strike_defaults(buyer, make_strike):
    strike = make_strike(buyer)
    assert strike.reason == StrikeReason.NO_SHOW_AUTO
    assert strike.consumed_at is None and strike.suspension is None
    assert strike.voided_at is None and strike.voided_by is None and strike.void_reason == ""
    assert strike.reservation.penalty_strike == strike
    assert list(buyer.penalty_strikes.all()) == [strike]


def test_suspension_defaults(buyer, make_suspension):
    suspension = make_suspension(buyer)
    assert suspension.created_by == SuspensionCreatedBy.SYSTEM
    assert suspension.lifted_at is None and suspension.lift_reason == ""
    assert suspension.ends_at - suspension.starts_at == timedelta(days=7)


def test_dispute_defaults(buyer, make_strike):
    dispute = NoShowDispute.objects.create(strike=make_strike(buyer), reason="Sí fui.")
    assert dispute.status == DisputeStatus.OPEN
    assert dispute.resolved_at is None and dispute.resolution_note == ""


# --- Strike ----------------------------------------------------------------------------------


def test_one_strike_per_reservation(buyer, make_strike):
    strike = make_strike(buyer)
    with pytest.raises(IntegrityError), transaction.atomic():
        UserPenaltyStrike.objects.create(user=buyer, reservation=strike.reservation)


def test_strike_reason_must_be_valid(buyer, make_strike):
    with _violates("strike_reason_valid"):
        make_strike(buyer, reason="MANUAL")


@pytest.mark.parametrize(
    "fields",
    [
        {"voided_at": "now"},
        {"voided_at": "now", "void_reason": "   "},
        {"void_reason": "motivo sin fecha"},
    ],
)
def test_strike_void_fields_must_be_coherent(buyer, make_strike, fields):
    if fields.get("voided_at") == "now":
        fields = {**fields, "voided_at": timezone.now()}
    with _violates("strike_void_fields_coherent"):
        make_strike(buyer, **fields)


def test_strike_consumed_without_suspension_is_rejected(buyer, make_strike):
    with _violates("strike_consumed_fields_coherent"):
        make_strike(buyer, consumed_at=timezone.now())


def test_strike_suspension_without_consumed_at_is_rejected(buyer, make_strike, make_suspension):
    with _violates("strike_consumed_fields_coherent"):
        make_strike(buyer, suspension=make_suspension(buyer))


def test_strike_legit_transitions(buyer, admin_user, make_strike, make_suspension):
    """consumir → restaurar (hermano en void_strike) → consumir → anular estando consumido."""
    strike = make_strike(buyer)
    suspension = make_suspension(buyer)
    now = timezone.now()

    UserPenaltyStrike.objects.filter(pk=strike.pk).update(consumed_at=now, suspension=suspension)
    UserPenaltyStrike.objects.filter(pk=strike.pk).update(consumed_at=None, suspension=None)
    UserPenaltyStrike.objects.filter(pk=strike.pk).update(consumed_at=now, suspension=suspension)
    UserPenaltyStrike.objects.filter(pk=strike.pk).update(
        voided_at=now, voided_by=admin_user, void_reason="Disputa aprobada."
    )

    strike.refresh_from_db()
    assert strike.voided_at and strike.consumed_at and strike.suspension_id == suspension.id


def test_deleting_void_admin_keeps_strike_coherent(buyer, admin_user, make_strike):
    strike = make_strike(buyer, voided_at=timezone.now(), voided_by=admin_user, void_reason="x")
    admin_user.delete()
    strike.refresh_from_db()
    assert strike.voided_by is None and strike.voided_at is not None


def test_strike_protects_its_reservation(buyer, make_strike):
    strike = make_strike(buyer)
    with pytest.raises(ProtectedError), transaction.atomic():
        strike.reservation.delete()


def test_suspension_with_strikes_is_protected(buyer, make_strike, make_suspension):
    suspension = make_suspension(buyer)
    make_strike(buyer, consumed_at=timezone.now(), suspension=suspension)
    with pytest.raises(ProtectedError), transaction.atomic():
        suspension.delete()


# --- Suspensión ------------------------------------------------------------------------------


@pytest.mark.parametrize("delta", [timedelta(0), timedelta(seconds=-1)])
def test_suspension_must_end_after_start(buyer, delta):
    now = timezone.now()
    with _violates("suspension_ends_after_starts"):
        UserSuspension.objects.create(user=buyer, starts_at=now, ends_at=now + delta)


def test_suspension_created_by_must_be_valid(buyer, make_suspension):
    with _violates("suspension_created_by_valid"):
        make_suspension(buyer, created_by="CRON")


@pytest.mark.parametrize(
    "fields",
    [{"lifted_at": "now"}, {"lifted_at": "now", "lift_reason": " "}, {"lift_reason": "x"}],
)
def test_suspension_lift_fields_must_be_coherent(buyer, make_suspension, fields):
    if fields.get("lifted_at") == "now":
        fields = {**fields, "lifted_at": timezone.now()}
    with _violates("suspension_lift_fields_coherent"):
        make_suspension(buyer, **fields)


def test_suspension_lift_and_inherited_window_are_legit(buyer, admin_user, make_suspension):
    """Levantar S1 y crear S2 con la misma ventana (void_strike) respeta los CHECK."""
    first = make_suspension(buyer, starts_at=timezone.now() - timedelta(days=2))
    UserSuspension.objects.filter(pk=first.pk).update(
        lifted_at=timezone.now(), lifted_by=admin_user, lift_reason="Disputa aprobada."
    )
    second = UserSuspension.objects.create(
        user=buyer, starts_at=first.starts_at, ends_at=first.ends_at
    )
    assert second.starts_at < timezone.now() < second.ends_at


# --- Disputa ---------------------------------------------------------------------------------


def test_one_dispute_per_strike(buyer, make_strike):
    strike = make_strike(buyer)
    NoShowDispute.objects.create(strike=strike, reason="Sí fui.")
    with pytest.raises(IntegrityError), transaction.atomic():
        NoShowDispute.objects.create(strike=strike, reason="Otra vez.")


def test_dispute_reason_cannot_be_blank(buyer, make_strike):
    with _violates("dispute_reason_not_blank"):
        NoShowDispute.objects.create(strike=make_strike(buyer), reason="  \n ")


def test_dispute_status_must_be_valid(buyer, make_strike):
    with _violates("dispute_status_valid"):
        NoShowDispute.objects.create(
            strike=make_strike(buyer),
            reason="x",
            status="PENDING",
            resolved_at=timezone.now(),
            resolution_note="Aísla el CHECK de status.",
        )


@pytest.mark.parametrize(
    "fields", [{"resolved_at": "now"}, {"resolution_note": "nota en una disputa abierta"}]
)
def test_open_dispute_cannot_be_resolved(buyer, make_strike, fields):
    if fields.get("resolved_at") == "now":
        fields = {"resolved_at": timezone.now()}
    with _violates("dispute_open_unresolved"):
        NoShowDispute.objects.create(strike=make_strike(buyer), reason="x", **fields)


@pytest.mark.parametrize("status", [DisputeStatus.APPROVED, DisputeStatus.REJECTED])
@pytest.mark.parametrize(
    "fields",
    [{}, {"resolved_at": "now"}, {"resolved_at": "now", "resolution_note": "  "}, {"note": 1}],
)
def test_resolved_dispute_requires_date_and_note(buyer, make_strike, status, fields):
    data = {}
    if fields.get("resolved_at") == "now":
        data["resolved_at"] = timezone.now()
    if "resolution_note" in fields:
        data["resolution_note"] = fields["resolution_note"]
    if "note" in fields:
        data["resolution_note"] = "Nota sin fecha."
    with _violates("dispute_resolved_complete"):
        NoShowDispute.objects.create(strike=make_strike(buyer), reason="x", status=status, **data)


@pytest.mark.parametrize("status", [DisputeStatus.APPROVED, DisputeStatus.REJECTED])
def test_dispute_resolution_is_legit(buyer, admin_user, make_strike, status):
    dispute = NoShowDispute.objects.create(strike=make_strike(buyer), reason="Sí fui.")
    NoShowDispute.objects.filter(pk=dispute.pk).update(
        status=status, resolved_at=timezone.now(), resolved_by=admin_user, resolution_note="Ok."
    )
    dispute.refresh_from_db()
    assert dispute.status == status


def test_dispute_protects_strike(buyer, make_strike):
    dispute = NoShowDispute.objects.create(strike=make_strike(buyer), reason="Sí fui.")
    with pytest.raises(ProtectedError), transaction.atomic():
        dispute.strike.delete()


# --- Admin -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("model", "actions"),
    [
        (UserPenaltyStrike, {"void_strikes"}),
        (UserSuspension, set()),
        (NoShowDispute, {"approve_disputes", "reject_disputes"}),
    ],
)
def test_admin_fields_are_read_only_and_only_service_actions_exist(admin_user, model, actions):
    request = RequestFactory().get("/admin/")
    request.user = admin_user
    model_admin = site._registry[model]
    assert model_admin.has_add_permission(request) is False
    assert model_admin.has_change_permission(request) is False
    assert model_admin.has_delete_permission(request) is False
    assert set(model_admin.get_actions(request)) == actions
    assert set(model_admin.get_readonly_fields(request)) == set(model_admin.fields)


@pytest.mark.parametrize(
    "url",
    [
        "/admin/penalties/userpenaltystrike/",
        "/admin/penalties/usersuspension/",
        "/admin/penalties/noshowdispute/",
    ],
)
def test_admin_changelists_render(admin_client, buyer, make_strike, make_suspension, url):
    strike = make_strike(buyer)
    make_suspension(buyer)
    NoShowDispute.objects.create(strike=strike, reason="Sí fui.")
    assert admin_client.get(url).status_code == 200
