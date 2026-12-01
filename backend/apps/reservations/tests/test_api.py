"""Endpoints de reservas: flujo feliz, formato uniforme de errores, permisos, CSRF y propiedad."""

import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.testing import assert_error, make_client
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import active_sale_times, backdate, reserve
from apps.sales.models import SaleItem, SaleStatus
from apps.sellers.models import SellerProfile

pytestmark = pytest.mark.django_db

RESERVATIONS = "/api/v1/reservations/"
ME = "/api/v1/reservations/me/"


def detail_url(reservation_id) -> str:
    return f"{RESERVATIONS}{reservation_id}/"


def cancel_url(reservation_id) -> str:
    return f"{RESERVATIONS}{reservation_id}/cancel/"


def seller_list_url(sale_id) -> str:
    return f"/api/v1/seller/sales/{sale_id}/reservations/"


def release_url(reservation_id) -> str:
    return f"/api/v1/seller/reservations/{reservation_id}/release/"


def create_payload(sale, lines, request_id=None) -> dict:
    return {
        "sale_id": str(sale.id),
        "client_request_id": str(request_id or uuid.uuid4()),
        "items": [{"sale_item_id": str(item.id), "quantity": qty} for item, qty in lines],
    }


def _stock(item) -> int:
    return SaleItem.objects.values_list("available_stock", flat=True).get(pk=item.pk)


def _is_utc_iso(value: str) -> bool:
    return isinstance(value, str) and value.endswith("Z")


# --- Autenticación, CSRF y permisos ----------------------------------------------------------


def test_anonymous_gets_not_authenticated_everywhere():
    client = make_client()
    some_id = uuid.uuid4()
    assert_error(client.post(RESERVATIONS, {}, format="json"), 403, "NOT_AUTHENTICATED")
    assert_error(client.get(ME), 403, "NOT_AUTHENTICATED")
    assert_error(client.get(detail_url(some_id)), 403, "NOT_AUTHENTICATED")
    assert_error(client.post(cancel_url(some_id)), 403, "NOT_AUTHENTICATED")
    assert_error(client.get(seller_list_url(some_id)), 403, "NOT_AUTHENTICATED")
    assert_error(client.post(release_url(some_id), {}, format="json"), 403, "NOT_AUTHENTICATED")


def test_requests_without_proxy_secret_are_rejected(buyer):
    client = make_client(proxy=False)
    assert_error(client.get(ME), 403, "FORBIDDEN_PROXY")


@pytest.mark.parametrize("endpoint", ["create", "cancel", "release"])
def test_session_posts_require_csrf(
    endpoint, buyer_client, seller_client, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    client, url, body = {
        "create": (buyer_client, RESERVATIONS, create_payload(active_sale, [(brownie, 1)])),
        "cancel": (buyer_client, cancel_url(reservation.id), {}),
        "release": (seller_client, release_url(reservation.id), {"reason": "No llegó"}),
    }[endpoint]
    client.defaults.pop("HTTP_X_CSRFTOKEN")

    assert_error(client.post(url, body, format="json"), 403, "CSRF_FAILED")
    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED
    assert Reservation.objects.count() == 1


def test_non_seller_cannot_use_seller_endpoints(buyer_client, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    assert_error(buyer_client.get(seller_list_url(active_sale.id)), 403, "NOT_A_SELLER")
    assert_error(
        buyer_client.post(release_url(reservation.id), {"reason": "x"}, format="json"),
        403,
        "NOT_A_SELLER",
    )


def test_deactivated_seller_gets_403(seller_client, seller_profile, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    SellerProfile.objects.filter(pk=seller_profile.pk).update(is_active=False)
    assert_error(seller_client.get(seller_list_url(active_sale.id)), 403, "NOT_A_SELLER")
    assert_error(
        seller_client.post(release_url(reservation.id), {"reason": "x"}, format="json"),
        403,
        "NOT_A_SELLER",
    )


# --- POST /reservations/ ---------------------------------------------------------------------


def test_create_returns_201_with_detail(buyer_client, active_sale, brownie, cookie):
    response = buyer_client.post(
        RESERVATIONS, create_payload(active_sale, [(brownie, 2), (cookie, 1)]), format="json"
    )
    assert response.status_code == 201, response.content
    body = response.json()
    assert body["status"] == ReservationStatus.CONFIRMED
    assert body["total_amount_snapshot"] == "3.75"
    assert body["sale"]["id"] == str(active_sale.id) and body["sale"]["phase"] == "ACTIVE"
    assert {line["sale_item_id"] for line in body["items"]} == {str(brownie.id), str(cookie.id)}
    assert body["can_cancel"] is True
    assert _is_utc_iso(body["server_time"]) and _is_utc_iso(body["cancel_deadline_at"])
    assert _stock(brownie) == 8


def test_repeated_request_returns_200_with_the_same_reservation(buyer_client, active_sale, brownie):
    payload = create_payload(active_sale, [(brownie, 2)])
    first = buyer_client.post(RESERVATIONS, payload, format="json")
    second = buyer_client.post(RESERVATIONS, payload, format="json")
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json()["id"] == second.json()["id"]
    assert _stock(brownie) == 8 and Reservation.objects.count() == 1


def test_reused_request_id_with_other_payload_is_409(buyer_client, active_sale, brownie):
    request_id = uuid.uuid4()
    buyer_client.post(
        RESERVATIONS, create_payload(active_sale, [(brownie, 1)], request_id), format="json"
    )
    response = buyer_client.post(
        RESERVATIONS, create_payload(active_sale, [(brownie, 2)], request_id), format="json"
    )
    assert_error(response, 409, "IDEMPOTENCY_KEY_REUSED")


@pytest.mark.parametrize(
    ("mutate", "field"),
    [
        (lambda p: p.pop("client_request_id"), "client_request_id"),
        (lambda p: p.update(client_request_id="no-es-uuid"), "client_request_id"),
        (lambda p: p.update(client_request_id="x" * 65), "client_request_id"),
        (lambda p: p.pop("sale_id"), "sale_id"),
        (lambda p: p.update(items=[]), "items"),
        (lambda p: p["items"][0].update(quantity=0), "items"),
        (lambda p: p["items"][0].update(sale_item_id="nope"), "items"),
    ],
)
def test_create_validation_errors(buyer_client, active_sale, brownie, mutate, field):
    payload = create_payload(active_sale, [(brownie, 1)])
    mutate(payload)
    body = assert_error(
        buyer_client.post(RESERVATIONS, payload, format="json"), 400, "VALIDATION_ERROR"
    )
    assert field in body["details"]
    assert _stock(brownie) == 10


def test_duplicate_items_are_rejected(buyer_client, active_sale, brownie):
    payload = create_payload(active_sale, [(brownie, 1), (brownie, 2)])
    body = assert_error(
        buyer_client.post(RESERVATIONS, payload, format="json"), 400, "VALIDATION_ERROR"
    )
    assert "items" in body["details"]


def test_unverified_buyer_gets_403(buyer_client, buyer, active_sale, brownie):
    buyer.email_verified_at = None
    buyer.save(update_fields=["email_verified_at"])
    response = buyer_client.post(
        RESERVATIONS, create_payload(active_sale, [(brownie, 1)]), format="json"
    )
    assert_error(response, 403, "EMAIL_NOT_VERIFIED")


def test_insufficient_stock_is_409_with_details(buyer_client, active_sale, make_item):
    item = make_item(active_sale, initial_stock=1, available_stock=1)
    body = assert_error(
        buyer_client.post(RESERVATIONS, create_payload(active_sale, [(item, 2)]), format="json"),
        409,
        "INSUFFICIENT_STOCK",
    )
    assert body["details"] == {"sale_item_id": str(item.id), "available_stock": 1, "requested": 2}


def test_closed_sale_is_409(buyer_client, seller_profile, make_sale, make_item):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=6),
        ends_at=now - timedelta(hours=3),
    )
    response = buyer_client.post(
        RESERVATIONS, create_payload(sale, [(make_item(sale), 1)]), format="json"
    )
    assert_error(response, 409, "SALE_PHASE_INVALID")


# --- GET /reservations/me/ y /reservations/{id}/ ---------------------------------------------


def test_my_reservations_lists_only_mine_newest_first(
    buyer_client, buyer, other_buyer, seller_profile, active_sale, brownie, make_sale, make_item
):
    older, _ = reserve(buyer, active_sale, [(brownie, 1)])
    backdate(older, minutes=10)
    other_sale = make_sale(seller_profile, **active_sale_times())
    newer, _ = reserve(buyer, other_sale, [(make_item(other_sale), 1)])
    reserve(other_buyer, active_sale, [(brownie, 1)])

    response = buyer_client.get(ME)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"server_time", "results"} and _is_utc_iso(body["server_time"])
    assert [r["id"] for r in body["results"]] == [str(newer.id), str(older.id)]


def test_detail_of_my_reservation(buyer_client, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 2)])
    response = buyer_client.get(detail_url(reservation.id))
    assert response.status_code == 200
    body = response.json()
    assert body["public_code"] == reservation.public_code
    assert body["seller"]["venture_name"] == active_sale.seller.venture_name
    assert body["sale"]["accepted_payment_methods"] == ["CASH"]


def test_detail_of_someone_elses_reservation_is_404(
    other_buyer_client, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    assert_error(other_buyer_client.get(detail_url(reservation.id)), 404, "NOT_FOUND")
    assert_error(other_buyer_client.post(cancel_url(reservation.id)), 404, "NOT_FOUND")


# --- POST /reservations/{id}/cancel/ ---------------------------------------------------------


def test_cancel_my_reservation(buyer_client, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 3)])
    response = buyer_client.post(cancel_url(reservation.id))
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["status"] == ReservationStatus.CANCELLED_BY_BUYER
    assert body["can_cancel"] is False and body["cancelled_at"]
    assert _stock(brownie) == 10
    assert_error(buyer_client.post(cancel_url(reservation.id)), 409, "RESERVATION_NOT_CONFIRMED")


def test_cancel_after_the_window_is_409(buyer_client, buyer, seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile, **active_sale_times(ends_in_minutes=29))
    reservation, _ = reserve(buyer, sale, [(make_item(sale), 1)])
    body = assert_error(
        buyer_client.post(cancel_url(reservation.id)), 409, "CANCELLATION_WINDOW_CLOSED"
    )
    assert _is_utc_iso(body["details"]["cancel_deadline_at"])


# --- GET /seller/sales/{id}/reservations/ ----------------------------------------------------


def test_seller_lists_reservations_of_own_sale(
    seller_client, buyer, other_buyer, active_sale, brownie
):
    first, _ = reserve(buyer, active_sale, [(brownie, 1)])
    backdate(first, minutes=40)
    second, _ = reserve(other_buyer, active_sale, [(brownie, 2)])

    response = seller_client.get(seller_list_url(active_sale.id))
    assert response.status_code == 200
    body = response.json()
    assert _is_utc_iso(body["server_time"])
    assert [r["id"] for r in body["results"]] == [str(first.id), str(second.id)]
    by_id = {r["id"]: r for r in body["results"]}
    assert by_id[str(first.id)]["can_release"] is True
    assert by_id[str(second.id)]["can_release"] is False
    assert _is_utc_iso(by_id[str(second.id)]["release_available_at"])


def test_seller_list_is_404_for_unknown_or_foreign_sales(
    seller_client, other_seller_profile, make_sale
):
    foreign = make_sale(other_seller_profile, status=SaleStatus.PUBLISHED)
    assert_error(seller_client.get(seller_list_url(uuid.uuid4())), 404, "NOT_FOUND")
    assert_error(seller_client.get(seller_list_url(foreign.id)), 404, "NOT_FOUND")


def test_seller_list_of_own_sale_without_reservations_is_empty(seller_client, active_sale):
    response = seller_client.get(seller_list_url(active_sale.id))
    assert response.status_code == 200 and response.json()["results"] == []


# --- POST /seller/reservations/{id}/release/ -------------------------------------------------


def test_seller_releases_a_reservation(seller_client, seller_profile, buyer, active_sale, brownie):
    reservation = backdate(reserve(buyer, active_sale, [(brownie, 2)])[0], minutes=31)
    response = seller_client.post(
        release_url(reservation.id), {"reason": "No llegó"}, format="json"
    )
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["status"] == ReservationStatus.CANCELLED_BY_SELLER
    assert body["cancellation_reason"] == "No llegó" and body["can_release"] is False
    assert _is_utc_iso(body["server_time"])
    assert SellerProfile.objects.get(pk=seller_profile.pk).releases_count == 1
    assert _stock(brownie) == 10


@pytest.mark.parametrize("body", [{}, {"reason": ""}, {"reason": "   "}])
def test_release_requires_a_reason(seller_client, buyer, active_sale, brownie, body):
    reservation = backdate(reserve(buyer, active_sale, [(brownie, 1)])[0], minutes=31)
    assert_error(
        seller_client.post(release_url(reservation.id), body, format="json"),
        400,
        "RELEASE_REASON_REQUIRED",
    )


def test_release_reason_too_long_is_400(seller_client, buyer, active_sale, brownie):
    reservation = backdate(reserve(buyer, active_sale, [(brownie, 1)])[0], minutes=31)
    body = assert_error(
        seller_client.post(release_url(reservation.id), {"reason": "x" * 501}, format="json"),
        400,
        "VALIDATION_ERROR",
    )
    assert "reason" in body["details"]


def test_release_within_the_lock_is_409(seller_client, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    body = assert_error(
        seller_client.post(release_url(reservation.id), {"reason": "x"}, format="json"),
        409,
        "RELEASE_LOCK_ACTIVE",
    )
    assert _is_utc_iso(body["details"]["release_available_at"])


def test_other_seller_cannot_release(other_seller_client, buyer, active_sale, brownie):
    reservation = backdate(reserve(buyer, active_sale, [(brownie, 1)])[0], minutes=31)
    assert_error(
        other_seller_client.post(release_url(reservation.id), {"reason": "x"}, format="json"),
        404,
        "NOT_FOUND",
    )
