"""Integración de penalizaciones con create_reservation (HTTP), el cron y el Django Admin."""

import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth.models import Permission
from django.core import mail
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.core.models import AuditLog
from apps.core.testing import CRON_SECRET, assert_error
from apps.penalties import services
from apps.penalties.models import (
    DisputeStatus,
    NoShowDispute,
    UserPenaltyStrike,
    UserSuspension,
)
from apps.penalties.tests.conftest import closed_sale_times
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import active_sale_times

RESERVATIONS = "/api/v1/reservations/"
CRON = "/api/v1/cron/sweep/"


@pytest.fixture
def overdue(seller_profile, make_sale, make_item, make_reservation):
    def _make(user):
        sale = make_sale(seller_profile, **closed_sale_times())
        return make_reservation(sale, user, [(make_item(sale), 1)])

    return _make


@pytest.fixture
def live_sale(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile, **active_sale_times())
    return sale, make_item(sale, unit_price=Decimal("1.50"))


def _payload(sale, item) -> dict:
    return {
        "sale_id": str(sale.id),
        "client_request_id": str(uuid.uuid4()),
        "items": [{"sale_item_id": str(item.id), "quantity": 1}],
    }


# --- create_reservation: la materialización sobrevive al 403 ---------------------------------


@pytest.mark.django_db(transaction=True)
def test_403_user_suspended_keeps_strikes_and_suspension_committed(
    buyer, buyer_client, overdue, live_sale
):
    """Sin envoltura de test: lo que se ve después del 403 está confirmado en la base."""
    first, second = overdue(buyer), overdue(buyer)
    sale, item = live_sale

    response = buyer_client.post(RESERVATIONS, _payload(sale, item), format="json")

    body = assert_error(response, 403, "USER_SUSPENDED")
    assert not connection.in_atomic_block
    suspension = UserSuspension.objects.get(user=buyer)
    assert body["details"] == {"ends_at": suspension.ends_at.isoformat().replace("+00:00", "Z")}
    assert UserPenaltyStrike.objects.filter(user=buyer, suspension=suspension).count() == 2
    for reservation in (first, second):
        reservation.refresh_from_db()
        assert reservation.status == ReservationStatus.NO_SHOW
    assert not Reservation.objects.filter(sale=sale).exists()


@pytest.mark.django_db
def test_strike_from_31_days_ago_does_not_block_reserving(buyer, buyer_client, overdue, live_sale):
    overdue(buyer)
    services.materialize_no_shows()
    UserPenaltyStrike.objects.filter(user=buyer).update(created_at=timezone.now() - timedelta(31))
    overdue(buyer)
    sale, item = live_sale

    response = buyer_client.post(RESERVATIONS, _payload(sale, item), format="json")

    assert response.status_code == 201, response.content
    assert UserPenaltyStrike.objects.filter(user=buyer).count() == 2
    assert not UserSuspension.objects.exists()


# --- Cron HTTP -------------------------------------------------------------------------------


def _cron_client() -> APIClient:
    return APIClient(enforce_csrf_checks=True, HTTP_X_CRON_SECRET=CRON_SECRET)


@pytest.mark.django_db
def test_cron_sweep_materializes_and_reports_summary(buyer, other_buyer, overdue):
    overdue(buyer)
    overdue(buyer)
    overdue(other_buyer)

    response = _cron_client().post(CRON)

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "materialized": 3,
        "strikes_created": 3,
        "suspensions_created": 1,
        "failed": 0,
    }
    assert set(AuditLog.objects.filter(action="STRIKE_ISSUED").values_list("actor", flat=True)) == {
        None
    }


@pytest.mark.django_db
def test_cron_sweep_reports_partial_when_a_buyer_fails(buyer, other_buyer, overdue, monkeypatch):
    overdue(buyer)
    overdue(other_buyer)
    real = services.materialize_for_locked_user

    def explode_for_buyer(user, now, **kwargs):
        if user.pk == buyer.pk:
            raise RuntimeError("fallo inesperado")
        return real(user, now, **kwargs)

    monkeypatch.setattr(services, "materialize_for_locked_user", explode_for_buyer)

    response = _cron_client().post(CRON)

    assert response.status_code == 200
    assert response.json()["status"] == "partial"
    assert response.json()["failed"] == 1
    assert response.json()["materialized"] == 1


@pytest.mark.django_db
def test_cron_sweep_without_secret_does_not_materialize(buyer, overdue):
    reservation = overdue(buyer)
    assert_error(APIClient().post(CRON), 403, "UNAUTHORIZED")
    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED


# --- Django Admin: acciones auditadas que delegan en services --------------------------------

STRIKES_ADMIN = "/admin/penalties/userpenaltystrike/"
DISPUTES_ADMIN = "/admin/penalties/noshowdispute/"


@pytest.fixture
def suspended(buyer, overdue):
    overdue(buyer)
    overdue(buyer)
    services.materialize_no_shows()
    a, b = UserPenaltyStrike.objects.filter(user=buyer).order_by("created_at", "id")
    return a, b, UserSuspension.objects.get(user=buyer)


def _action(client, url, action, pks, **extra):
    data = {"action": action, "_selected_action": [str(pk) for pk in pks], **extra}
    return client.post(url, data)


@pytest.mark.django_db
def test_admin_void_action_asks_reason_then_delegates_to_void_strike(admin_client, suspended):
    a, b, s1 = suspended

    form_page = _action(admin_client, STRIKES_ADMIN, "void_strikes", [a.pk])
    assert form_page.status_code == 200
    assert b"Anular strikes" in form_page.content
    a.refresh_from_db()
    assert a.voided_at is None  # mostrar el formulario no muta nada

    blank = _action(admin_client, STRIKES_ADMIN, "void_strikes", [a.pk], apply="1", reason=" ")
    assert blank.status_code == 200  # formulario inválido: se vuelve a mostrar
    a.refresh_from_db()
    assert a.voided_at is None

    response = _action(
        admin_client, STRIKES_ADMIN, "void_strikes", [a.pk], apply="1", reason="Error del vendedor."
    )
    assert response.status_code == 302
    a.refresh_from_db()
    s1.refresh_from_db()
    b.refresh_from_db()
    assert a.void_reason == "Error del vendedor." and a.voided_by.is_superuser
    assert s1.lifted_at is not None and b.consumed_at is None
    assert AuditLog.objects.filter(action="STRIKE_VOIDED", actor=a.voided_by).exists()


@pytest.mark.django_db
def test_admin_void_action_reports_domain_errors(admin_client, admin_user, suspended):
    a = suspended[0]
    services.void_strike(a.pk, admin_user=admin_user, void_reason="Antes.")

    response = _action(
        admin_client, STRIKES_ADMIN, "void_strikes", [a.pk], apply="1", reason="Otra vez."
    )

    assert response.status_code == 302
    messages = [str(m) for m in response.wsgi_request._messages]
    assert any("ya estaba anulada" in m for m in messages)


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("action", "decision"),
    [("approve_disputes", DisputeStatus.APPROVED), ("reject_disputes", DisputeStatus.REJECTED)],
)
def test_admin_dispute_actions_delegate_to_resolve(
    admin_client, buyer, suspended, action, decision
):
    a, b, s1 = suspended
    dispute = services.create_noshow_dispute(buyer, a.pk, reason="Sí retiré.")
    mail.outbox.clear()

    response = _action(admin_client, DISPUTES_ADMIN, action, [dispute.pk], apply="1", reason="Ok.")

    assert response.status_code == 302
    dispute.refresh_from_db()
    s1.refresh_from_db()
    assert dispute.status == decision and dispute.resolution_note == "Ok."
    assert (s1.lifted_at is not None) == (decision == DisputeStatus.APPROVED)
    assert AuditLog.objects.filter(action="NO_SHOW_DISPUTE_RESOLVED").count() == 1


@pytest.mark.django_db
def test_staff_without_change_permission_cannot_run_actions(client, buyer, suspended):
    staff = buyer.__class__.objects.create_user(
        email="staff@example.com", password="x", full_name="Staff", phone_number="0990000000"
    )
    staff.is_staff = True
    staff.save(update_fields=["is_staff"])
    staff.user_permissions.add(Permission.objects.get(codename="view_userpenaltystrike"))
    client.force_login(staff)
    a = suspended[0]
    assert client.get(STRIKES_ADMIN).status_code == 200  # puede ver el listado
    assert b"void_strikes" not in client.get(STRIKES_ADMIN).content  # pero no la acción

    _action(client, STRIKES_ADMIN, "void_strikes", [a.pk], apply="1", reason="x")

    a.refresh_from_db()
    assert a.voided_at is None
    assert not NoShowDispute.objects.exists()
