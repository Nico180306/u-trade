"""API de reseñas: POST /api/v1/reservations/{id}/review/ y GET /api/v1/sellers/{id}/reviews/.

Autenticación, proxy, CSRF, 404 por propiedad, formato uniforme de errores, privacidad del JSON
público (LOPDP), paginación, pureza del GET (Regla 2) y número fijo de consultas (sin N+1).
"""

import json
import uuid
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.accounts.models import User
from apps.accounts.services import anonymize_user_account
from apps.core.testing import USER_PASSWORD, assert_error, make_client, write_statements
from apps.reservations.models import ReservationStatus
from apps.reviews import services
from apps.reviews.models import Review
from apps.reviews.tests.conftest import _make_buyer

pytestmark = pytest.mark.django_db

# Vista pública anónima: perfil del vendedor + COUNT + página de reseñas (JOIN comprador).
LIST_QUERIES = 3


def review_url(reservation_id) -> str:
    return f"/api/v1/reservations/{reservation_id}/review/"


def list_url(seller_id) -> str:
    return f"/api/v1/sellers/{seller_id}/reviews/"


def _review(buyer, make_delivered, rating=5, comment="", seller=None):
    return services.create_review(
        buyer, make_delivered(buyer, seller=seller).id, rating=rating, comment=comment
    )


# --- POST: autenticación, proxy y CSRF -------------------------------------------------------


def test_anonymous_cannot_review(buyer, make_delivered):
    reservation = make_delivered(buyer)
    response = make_client().post(review_url(reservation.id), {"rating": 5}, format="json")
    assert_error(response, 403, "NOT_AUTHENTICATED")
    assert not Review.objects.exists()


def test_requests_without_proxy_secret_are_rejected(seller_profile):
    client = make_client(proxy=False)
    assert_error(client.get(list_url(seller_profile.id)), 403, "FORBIDDEN_PROXY")
    assert_error(client.post(review_url(uuid.uuid4()), {}), 403, "FORBIDDEN_PROXY")


def test_review_without_csrf_token_is_rejected(buyer, buyer_client, make_delivered):
    reservation = make_delivered(buyer)
    buyer_client.defaults.pop("HTTP_X_CSRFTOKEN")
    response = buyer_client.post(review_url(reservation.id), {"rating": 5}, format="json")
    assert_error(response, 403, "CSRF_FAILED")
    assert not Review.objects.exists()


# --- POST: casos de negocio ------------------------------------------------------------------


def test_create_review_returns_201(buyer, buyer_client, seller_profile, make_delivered):
    reservation = make_delivered(buyer)
    response = buyer_client.post(
        review_url(reservation.id), {"rating": 4, "comment": "  Muy rico.  "}, format="json"
    )
    assert response.status_code == 201, response.content
    body = response.json()
    assert set(body) == {"id", "reservation_id", "seller_id", "rating", "comment", "created_at"}
    assert body["reservation_id"] == str(reservation.id)
    assert body["seller_id"] == str(seller_profile.id)
    assert (body["rating"], body["comment"]) == (4, "Muy rico.")
    assert Review.objects.get().pk == uuid.UUID(body["id"])
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count) == (Decimal("4.00"), 1)


def test_comment_is_optional(buyer, buyer_client, make_delivered):
    response = buyer_client.post(review_url(make_delivered(buyer).id), {"rating": 5}, format="json")
    assert response.status_code == 201 and response.json()["comment"] == ""


def test_someone_elses_reservation_is_not_found(other_buyer, buyer_client, make_delivered):
    reservation = make_delivered(other_buyer)
    response = buyer_client.post(review_url(reservation.id), {"rating": 5}, format="json")
    assert_error(response, 404, "NOT_FOUND")
    assert not Review.objects.exists()


def test_unknown_reservation_is_not_found(buyer_client):
    response = buyer_client.post(review_url(uuid.uuid4()), {"rating": 5}, format="json")
    assert_error(response, 404, "NOT_FOUND")


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({}, "rating"),
        ({"rating": 0}, "rating"),
        ({"rating": 6}, "rating"),
        ({"rating": "excelente"}, "rating"),
        ({"rating": 5, "comment": "x" * 501}, "comment"),
    ],
)
def test_invalid_payload_is_400(buyer, buyer_client, make_delivered, body, field):
    response = buyer_client.post(review_url(make_delivered(buyer).id), body, format="json")
    assert field in assert_error(response, 400, "VALIDATION_ERROR")["details"]
    assert not Review.objects.exists()


def test_not_delivered_is_409(buyer, buyer_client, make_delivered):
    reservation = make_delivered(buyer, status=ReservationStatus.CONFIRMED)
    response = buyer_client.post(review_url(reservation.id), {"rating": 5}, format="json")
    assert_error(response, 409, "RESERVATION_NOT_DELIVERED")


def test_second_review_of_same_reservation_is_409(buyer, buyer_client, make_delivered):
    reservation = make_delivered(buyer)
    buyer_client.post(review_url(reservation.id), {"rating": 5}, format="json")
    response = buyer_client.post(review_url(reservation.id), {"rating": 1}, format="json")
    assert_error(response, 409, "REVIEW_ALREADY_EXISTS")


def test_seller_cooldown_is_409_with_cooldown_until(buyer, buyer_client, make_delivered):
    buyer_client.post(review_url(make_delivered(buyer).id), {"rating": 5}, format="json")
    response = buyer_client.post(review_url(make_delivered(buyer).id), {"rating": 1}, format="json")
    body = assert_error(response, 409, "SELLER_COOLDOWN_30D")
    assert set(body["details"]) == {"cooldown_until"}


def test_seller_cannot_review_own_sale(seller_profile, seller_client, make_delivered):
    reservation = make_delivered(seller_profile.user)
    response = seller_client.post(review_url(reservation.id), {"rating": 5}, format="json")
    assert_error(response, 403, "CANNOT_REVIEW_OWN_SALE")


def test_review_get_is_not_allowed(buyer, buyer_client, make_delivered):
    response = buyer_client.get(review_url(make_delivered(buyer).id))
    assert_error(response, 405, "METHOD_NOT_ALLOWED")


# --- GET /sellers/{id}/reviews/ --------------------------------------------------------------


def test_list_is_public_and_only_shows_visible_reviews(seller_profile, admin_user, make_delivered):
    first = _review(_make_buyer("uno@example.com"), make_delivered, rating=5, comment="Top.")
    hidden = _review(_make_buyer("dos@example.com"), make_delivered, rating=1)
    third = _review(_make_buyer("tres@example.com"), make_delivered, rating=3)
    services.moderate_review(hidden.id, admin_user=admin_user, hidden=True, reason="Spam.")

    response = make_client().get(list_url(seller_profile.id))

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"count", "next", "previous", "results"}
    assert body["count"] == 2
    assert [item["id"] for item in body["results"]] == [str(third.id), str(first.id)]


def test_list_only_includes_reviews_of_that_seller(
    seller_profile, other_seller_profile, make_delivered
):
    mine = _review(_make_buyer("uno@example.com"), make_delivered)
    _review(_make_buyer("dos@example.com"), make_delivered, seller=other_seller_profile)
    body = make_client().get(list_url(seller_profile.id)).json()
    assert [item["id"] for item in body["results"]] == [str(mine.id)]


def test_list_of_unknown_or_inactive_seller_is_404(seller_profile, make_delivered):
    _review(_make_buyer("uno@example.com"), make_delivered)
    client = make_client()
    assert_error(client.get(list_url(uuid.uuid4())), 404, "NOT_FOUND")
    seller_profile.is_active = False
    seller_profile.save(update_fields=["is_active"])
    assert_error(client.get(list_url(seller_profile.id)), 404, "NOT_FOUND")


def test_empty_list(seller_profile):
    body = make_client().get(list_url(seller_profile.id)).json()
    assert body == {"count": 0, "next": None, "previous": None, "results": []}


def test_pagination_defaults_to_20_and_caps_limit_at_50(seller_profile, make_delivered):
    for index in range(55):
        _review(_make_buyer(f"p{index}@example.com"), make_delivered, rating=1 + index % 5)
    client = make_client()

    default = client.get(list_url(seller_profile.id)).json()
    assert (default["count"], len(default["results"])) == (55, 20)
    assert "limit=20" in default["next"] and "offset=20" in default["next"]

    capped = client.get(list_url(seller_profile.id), {"limit": 500}).json()
    assert len(capped["results"]) == 50

    last_page = client.get(list_url(seller_profile.id), {"limit": 20, "offset": 40}).json()
    assert len(last_page["results"]) == 15 and last_page["next"] is None

    ids = [item["id"] for item in default["results"]]
    page_two = client.get(default["next"]).json()["results"]
    assert not set(ids) & {item["id"] for item in page_two}


# --- Privacidad del JSON público -------------------------------------------------------------


def _keys(value) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in _keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in _keys(v)}
    return set()


def test_public_json_exposes_only_first_name_and_badge(seller_profile, make_delivered, admin_user):
    student = User.objects.create_user(
        email="lucia.fernandez@example.com",
        password=USER_PASSWORD,
        full_name="Lucía Fernández Mora",
        phone_number="0987654321",
    )
    student.uisek_email = "lfernandez@uisek.edu.ec"
    student.uisek_email_verified_at = timezone.now()
    student.save(update_fields=["uisek_email", "uisek_email_verified_at"])
    external = _make_buyer("externo@example.com")
    review = _review(student, make_delivered, rating=5, comment="Delicioso.")
    _review(external, make_delivered, rating=4)

    response = make_client().get(list_url(seller_profile.id))
    raw = response.content.decode()
    by_id = {item["id"]: item for item in response.json()["results"]}

    assert _keys(response.json()["results"]) == {
        "id",
        "rating",
        "comment",
        "created_at",
        "buyer_display_name",
        "is_uisek_verified_buyer",
        "is_own",
    }
    item = by_id[str(review.id)]
    assert item["buyer_display_name"] == "Lucía"
    assert item["is_uisek_verified_buyer"] is True
    assert item["is_own"] is False
    others = [value for key, value in by_id.items() if key != str(review.id)]
    assert others[0]["is_uisek_verified_buyer"] is False
    assert others[0]["is_own"] is False
    for secret in (
        "Fernández",
        "Mora",
        student.email,
        student.uisek_email,
        student.phone_number,
        str(student.id),
        str(external.id),
        external.email,
        str(review.reservation_id),
        seller_profile.contact_phone,
        "hide_reason",
        "hidden",
    ):
        assert secret not in raw, secret


def test_anonymized_buyer_appears_as_deleted_user(seller_profile, make_delivered):
    buyer = User.objects.create_user(
        email="borrame@example.com", password=USER_PASSWORD, full_name="Pedro Pérez"
    )
    buyer.uisek_email = "pperez@uisek.edu.ec"
    buyer.uisek_email_verified_at = timezone.now()
    buyer.save(update_fields=["uisek_email", "uisek_email_verified_at"])
    _review(buyer, make_delivered, rating=2)
    anonymize_user_account(buyer)

    response = make_client().get(list_url(seller_profile.id))
    item = response.json()["results"][0]

    assert item["buyer_display_name"] == "Usuario eliminado"
    assert item["is_uisek_verified_buyer"] is False
    assert "Pedro" not in response.content.decode()
    assert "deleted_" not in response.content.decode()


def test_buyer_without_name_appears_as_generic_buyer(seller_profile, make_delivered):
    buyer = _make_buyer("sinnombre@example.com")
    User.objects.filter(pk=buyer.pk).update(full_name="")
    buyer.refresh_from_db()
    _review(buyer, make_delivered)
    item = make_client().get(list_url(seller_profile.id)).json()["results"][0]
    assert item["buyer_display_name"] == "Comprador"


# --- Pureza y N+1 ----------------------------------------------------------------------------


def _get_with_queries(client, url):
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(url)
    assert response.status_code == 200
    return response, ctx


def test_list_query_count_is_constant_and_get_is_pure(seller_profile, make_delivered):
    client = make_client()
    _review(_make_buyer("q0@example.com"), make_delivered)
    _, with_one = _get_with_queries(client, list_url(seller_profile.id))

    for index in range(1, 5):
        _review(_make_buyer(f"q{index}@example.com"), make_delivered)
    response, with_five = _get_with_queries(client, list_url(seller_profile.id))

    assert len(response.json()["results"]) == 5
    assert len(with_one.captured_queries) == len(with_five.captured_queries) == LIST_QUERIES
    assert write_statements(with_five) == []


def test_logged_in_list_does_not_write(buyer_client, seller_profile, make_delivered):
    _review(_make_buyer("q0@example.com"), make_delivered)
    _, ctx = _get_with_queries(buyer_client, list_url(seller_profile.id))
    assert write_statements(ctx) == []


def test_list_marks_is_own_only_for_review_author(
    buyer, other_buyer, buyer_client, seller_profile, make_delivered
):
    own_review = _review(buyer, make_delivered, rating=5, comment="Propia.")
    other_review = _review(other_buyer, make_delivered, rating=4, comment="Ajena.")

    guest_results = {
        item["id"]: item["is_own"]
        for item in make_client().get(list_url(seller_profile.id)).json()["results"]
    }
    assert guest_results == {str(own_review.id): False, str(other_review.id): False}

    buyer_results = {
        item["id"]: item["is_own"]
        for item in buyer_client.get(list_url(seller_profile.id)).json()["results"]
    }
    assert buyer_results == {str(own_review.id): True, str(other_review.id): False}


def test_post_error_bodies_are_uniform_json(buyer, buyer_client, make_delivered):
    reservation = make_delivered(buyer, status=ReservationStatus.NO_SHOW)
    response = buyer_client.post(review_url(reservation.id), {"rating": 5}, format="json")
    body = json.loads(response.content)
    assert set(body) == {"code", "message", "details"}
