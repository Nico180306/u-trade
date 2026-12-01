"""API de penalizaciones: GET /api/v1/penalties/me/ y POST /api/v1/penalties/{id}/dispute/.

Autenticación, CSRF, 404 por propiedad, formato uniforme de errores, privacidad del JSON,
pureza del GET (Regla 2) y número fijo de consultas (sin N+1).
"""

import json
import uuid
from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.testing import assert_error, make_client, write_statements
from apps.penalties import services
from apps.penalties.models import NoShowDispute, UserPenaltyStrike, UserSuspension
from apps.penalties.tests.conftest import closed_sale_times
from apps.reservations.models import Reservation, ReservationStatus

pytestmark = pytest.mark.django_db

ME = "/api/v1/penalties/me/"

# sesión + usuario + strikes (JOIN reserva/venta/vendedor/disputa) + suspensiones + pendientes
ME_QUERIES = 5


def dispute_url(strike_id) -> str:
    return f"/api/v1/penalties/{strike_id}/dispute/"


@pytest.fixture
def overdue(seller_profile, make_sale, make_item, make_reservation):
    def _make(user):
        sale = make_sale(seller_profile, **closed_sale_times())
        return make_reservation(sale, user, [(make_item(sale), 1)])

    return _make


@pytest.fixture
def strike(buyer, overdue):
    overdue(buyer)
    services.materialize_no_shows()
    return UserPenaltyStrike.objects.get(user=buyer)


def _keys(value) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in _keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in _keys(v)}
    return set()


# --- Autenticación, proxy y CSRF -------------------------------------------------------------


def test_anonymous_is_not_authenticated(strike):
    client = make_client()
    assert_error(client.get(ME), 403, "NOT_AUTHENTICATED")
    assert_error(client.post(dispute_url(strike.pk), {"reason": "x"}), 403, "NOT_AUTHENTICATED")


def test_requests_without_proxy_secret_are_rejected():
    assert_error(make_client(proxy=False).get(ME), 403, "FORBIDDEN_PROXY")


def test_dispute_without_csrf_token_is_rejected_and_creates_nothing(buyer_client, strike):
    buyer_client.defaults.pop("HTTP_X_CSRFTOKEN")

    response = buyer_client.post(dispute_url(strike.pk), {"reason": "Sí retiré."}, format="json")

    assert_error(response, 403, "CSRF_FAILED")
    assert not NoShowDispute.objects.exists()


# --- POST /penalties/{id}/dispute/ -----------------------------------------------------------


def test_create_dispute_returns_201(buyer_client, strike):
    response = buyer_client.post(
        dispute_url(strike.pk), {"reason": "  Sí retiré.  "}, format="json"
    )

    assert response.status_code == 201, response.content
    body = response.json()
    assert set(body) == {
        "id",
        "strike_id",
        "status",
        "reason",
        "created_at",
        "resolved_at",
        "resolution_note",
        "server_time",
    }
    assert body["strike_id"] == str(strike.pk)
    assert (body["status"], body["reason"]) == ("OPEN", "Sí retiré.")
    assert body["resolved_at"] is None and body["resolution_note"] == ""
    assert NoShowDispute.objects.get().pk == uuid.UUID(body["id"])


def test_cannot_dispute_someone_elses_strike(other_buyer_client, strike):
    response = other_buyer_client.post(dispute_url(strike.pk), {"reason": "x"}, format="json")
    assert_error(response, 404, "NOT_FOUND")
    assert not NoShowDispute.objects.exists()


def test_dispute_of_unknown_strike_is_not_found(buyer_client, db):
    response = buyer_client.post(dispute_url(uuid.uuid4()), {"reason": "x"}, format="json")
    assert_error(response, 404, "NOT_FOUND")


@pytest.mark.parametrize("body", [{}, {"reason": ""}, {"reason": "   "}, {"reason": "x" * 1001}])
def test_invalid_reason_is_400(buyer_client, strike, body):
    body = assert_error(
        buyer_client.post(dispute_url(strike.pk), body, format="json"), 400, "VALIDATION_ERROR"
    )
    assert "reason" in body["details"]
    assert not NoShowDispute.objects.exists()


def test_reason_of_1000_characters_is_accepted(buyer_client, strike):
    response = buyer_client.post(dispute_url(strike.pk), {"reason": "x" * 1000}, format="json")
    assert response.status_code == 201


def test_duplicate_dispute_is_409(buyer_client, strike):
    buyer_client.post(dispute_url(strike.pk), {"reason": "Primera."}, format="json")
    response = buyer_client.post(dispute_url(strike.pk), {"reason": "Otra."}, format="json")
    assert_error(response, 409, "DISPUTE_ALREADY_EXISTS")


def test_dispute_after_window_is_409_with_deadline(buyer_client, strike):
    UserPenaltyStrike.objects.filter(pk=strike.pk).update(
        created_at=timezone.now() - timedelta(hours=72, minutes=1)
    )
    body = assert_error(
        buyer_client.post(dispute_url(strike.pk), {"reason": "Tarde."}, format="json"),
        409,
        "DISPUTE_WINDOW_CLOSED",
    )
    assert "dispute_deadline_at" in body["details"]


def test_dispute_of_voided_strike_is_409(buyer_client, admin_user, strike):
    services.void_strike(strike.pk, admin_user=admin_user, void_reason="Error.")
    response = buyer_client.post(dispute_url(strike.pk), {"reason": "x"}, format="json")
    assert_error(response, 409, "STRIKE_VOIDED")


def test_dispute_materializes_pending_no_shows_even_when_it_fails(buyer, buyer_client, overdue):
    pending = overdue(buyer)

    response = buyer_client.post(dispute_url(uuid.uuid4()), {"reason": "x"}, format="json")

    assert_error(response, 404, "NOT_FOUND")
    pending.refresh_from_db()
    assert pending.status == ReservationStatus.NO_SHOW
    assert UserPenaltyStrike.objects.filter(user=buyer).count() == 1


# --- GET /penalties/me/ ----------------------------------------------------------------------


def test_me_without_penalties(buyer_client, buyer):
    body = buyer_client.get(ME).json()
    assert body["strike_threshold"] == 2 and body["suspension_days"] == 7
    assert body["strike_window_days"] == 30 and body["dispute_window_hours"] == 72
    assert body["valid_strikes_count"] == 0 and body["active_suspension"] is None
    assert body["strikes"] == [] and body["suspensions"] == [] and body["pending_no_shows"] == []
    assert body["projected_new_suspension"] is False
    assert "server_time" in body


def test_me_shows_strikes_suspension_and_dispute(buyer, buyer_client, overdue):
    overdue(buyer)
    overdue(buyer)
    services.materialize_no_shows()
    first = UserPenaltyStrike.objects.filter(user=buyer).order_by("created_at", "id").first()
    services.create_noshow_dispute(buyer, first.pk, reason="Sí retiré.")
    suspension = UserSuspension.objects.get(user=buyer)

    body = buyer_client.get(ME).json()

    assert body["valid_strikes_count"] == 2 and body["strikes_toward_suspension"] == 0
    assert body["active_suspension"]["id"] == str(suspension.pk)
    assert body["active_suspension"]["is_active"] is True
    strikes = {s["id"]: s for s in body["strikes"]}
    disputed = strikes[str(first.pk)]
    assert disputed["dispute"]["status"] == "OPEN" and disputed["can_dispute"] is False
    assert disputed["suspension_id"] == str(suspension.pk) and disputed["is_valid"] is True
    other = next(s for s in body["strikes"] if s["id"] != str(first.pk))
    assert other["dispute"] is None and other["can_dispute"] is True
    assert set(disputed["reservation"]) == {"id", "public_code", "sale"}
    assert set(disputed["reservation"]["sale"]) == {
        "id",
        "title",
        "starts_at",
        "ends_at",
        "venture_name",
    }


def test_me_only_shows_own_data_and_minimal_sale_fields(
    buyer, other_buyer, buyer_client, overdue, admin_user
):
    mine = overdue(buyer)
    theirs = overdue(other_buyer)
    services.materialize_no_shows()
    services.void_strike(
        UserPenaltyStrike.objects.get(reservation=mine).pk,
        admin_user=admin_user,
        void_reason="Error.",
    )
    pending = overdue(buyer)

    response = buyer_client.get(ME)
    body = response.json()
    raw = json.dumps(body)

    assert [s["reservation"]["id"] for s in body["strikes"]] == [str(mine.pk)]
    assert [p["reservation_id"] for p in body["pending_no_shows"]] == [str(pending.pk)]
    assert str(theirs.pk) not in raw
    forbidden = {
        "contact_phone",
        "phone_number",
        "email",
        "qr_nonce",
        "buyer",
        "user",
        "voided_by",
        "lifted_by",
        "resolved_by",
        "client_request_id",
    }
    assert _keys(body) & forbidden == set()
    seller_user = mine.sale.seller.user
    for secret in (
        buyer.email,
        other_buyer.email,
        seller_user.email,
        mine.sale.seller.contact_phone,
        buyer.phone_number,
        admin_user.email,
        str(mine.qr_nonce),
        str(pending.qr_nonce),
    ):
        assert secret not in raw, secret


def test_me_projects_pending_no_shows_without_writing(buyer, buyer_client, overdue):
    first, second = overdue(buyer), overdue(buyer)
    before = list(Reservation.objects.order_by("id").values_list("status", "updated_at"))

    with CaptureQueriesContext(connection) as ctx:
        response = buyer_client.get(ME)

    assert response.status_code == 200
    assert write_statements(ctx) == []
    body = response.json()
    assert {p["reservation_id"] for p in body["pending_no_shows"]} == {
        str(first.pk),
        str(second.pk),
    }
    assert body["projected_strikes_toward_suspension"] == 2
    assert body["projected_new_suspension"] is True
    assert body["strikes"] == [] and body["active_suspension"] is None
    assert list(Reservation.objects.order_by("id").values_list("status", "updated_at")) == before
    assert not UserPenaltyStrike.objects.exists() and not UserSuspension.objects.exists()


def test_me_reflects_inherited_suspension_right_after_void(
    buyer, buyer_client, overdue, admin_user
):
    """Caso (3): A, B en S1 y C vigente → anular A crea S2 con la ventana de S1 y el GET la
    muestra de inmediato."""
    overdue(buyer)
    overdue(buyer)
    services.materialize_no_shows()
    overdue(buyer)
    services.materialize_no_shows()
    a = UserPenaltyStrike.objects.filter(user=buyer).order_by("created_at", "id").first()
    s1 = UserSuspension.objects.get(user=buyer)

    services.void_strike(a.pk, admin_user=admin_user, void_reason="Disputa aprobada.")
    body = buyer_client.get(ME).json()

    s2 = UserSuspension.objects.exclude(pk=s1.pk).get(user=buyer)
    active = body["active_suspension"]
    assert active["id"] == str(s2.pk)
    assert (active["starts_at"], active["ends_at"]) == (
        s1.starts_at.isoformat().replace("+00:00", "Z"),
        s1.ends_at.isoformat().replace("+00:00", "Z"),
    )
    lifted = next(s for s in body["suspensions"] if s["id"] == str(s1.pk))
    assert lifted["is_active"] is False and lifted["lifted_at"] is not None
    assert body["valid_strikes_count"] == 2


def test_me_query_count_is_constant(buyer, buyer_client, overdue):
    overdue(buyer)
    services.materialize_no_shows()
    overdue(buyer)
    with CaptureQueriesContext(connection) as small:
        assert buyer_client.get(ME).status_code == 200

    for _ in range(4):
        overdue(buyer)
    services.materialize_no_shows()
    strikes = UserPenaltyStrike.objects.filter(user=buyer).order_by("created_at", "id")
    services.create_noshow_dispute(buyer, strikes.last().pk, reason="x")
    for _ in range(3):
        overdue(buyer)
    with CaptureQueriesContext(connection) as large:
        body = buyer_client.get(ME).json()

    assert len(body["strikes"]) == 6 and len(body["pending_no_shows"]) == 3
    assert len(small.captured_queries) == len(large.captured_queries) == ME_QUERIES
