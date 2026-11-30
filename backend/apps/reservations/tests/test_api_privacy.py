"""Privacidad (LOPDP) y contrato: contact_phone solo en CONFIRMED, comprador mínimo para el
vendedor, qr_nonce nunca expuesto y ningún serializer con "__all__"."""

import inspect
import json
import uuid
from datetime import timedelta

import pytest
from django.utils import timezone
from drf_spectacular.generators import SchemaGenerator
from rest_framework import serializers as drf_serializers

from apps.reservations import serializers as reservation_serializers
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import backdate, reserve

pytestmark = pytest.mark.django_db

S = ReservationStatus
_STATE_FIELDS = {
    S.CONFIRMED: {},
    S.DELIVERED: {"delivered_at": True},
    S.NO_SHOW: {},
    S.CANCELLED_BY_BUYER: {"cancelled_at": True},
    S.CANCELLED_BY_SELLER: {"cancelled_at": True, "cancellation_reason": "Motivo"},
}


def _state_kwargs(status) -> dict:
    now = timezone.now()
    return {key: (now if value is True else value) for key, value in _STATE_FIELDS[status].items()}


def _keys(data) -> set[str]:
    """Todas las claves de un JSON anidado."""
    if isinstance(data, dict):
        return set(data) | {key for value in data.values() for key in _keys(value)}
    if isinstance(data, list):
        return {key for value in data for key in _keys(value)}
    return set()


# --- contact_phone del vendedor --------------------------------------------------------------


@pytest.mark.parametrize("status", list(_STATE_FIELDS), ids=str)
def test_seller_contact_phone_only_while_confirmed(
    status, buyer_client, buyer, seller_profile, active_sale, brownie, make_reservation
):
    reservation = make_reservation(
        active_sale, buyer, [(brownie, 1)], status=status, **_state_kwargs(status)
    )
    expected = seller_profile.contact_phone if status == S.CONFIRMED else None

    detail = buyer_client.get(f"/api/v1/reservations/{reservation.id}/").json()
    listed = buyer_client.get("/api/v1/reservations/me/").json()["results"][0]

    assert detail["seller"]["contact_phone"] == expected
    assert listed["seller"]["contact_phone"] == expected
    if expected is None:
        assert seller_profile.contact_phone not in json.dumps(detail)


def test_contact_phone_disappears_after_cancelling(
    buyer_client, buyer, seller_profile, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    before = buyer_client.get(f"/api/v1/reservations/{reservation.id}/").json()
    after = buyer_client.post(f"/api/v1/reservations/{reservation.id}/cancel/").json()
    assert before["seller"]["contact_phone"] == seller_profile.contact_phone
    assert after["seller"]["contact_phone"] is None


# --- Comprador mínimo en la vista del vendedor -----------------------------------------------


def test_seller_sees_only_the_buyer_full_name(seller_client, buyer, active_sale, brownie):
    reservation = backdate(reserve(buyer, active_sale, [(brownie, 1)])[0], minutes=31)
    listed = seller_client.get(f"/api/v1/seller/sales/{active_sale.id}/reservations/").json()
    released = seller_client.post(
        f"/api/v1/seller/reservations/{reservation.id}/release/",
        {"reason": "No llegó"},
        format="json",
    ).json()

    for payload in (listed["results"][0], released):
        assert payload["buyer"] == {"full_name": buyer.full_name}
        raw = json.dumps(payload)
        assert buyer.email not in raw and buyer.phone_number not in raw
        assert not {"email", "phone_number", "uisek_email"} & _keys(payload)


# --- qr_nonce nunca expuesto -----------------------------------------------------------------


def test_qr_nonce_never_appears_in_any_response(
    buyer_client,
    other_buyer_client,
    seller_client,
    other_seller_client,
    buyer,
    active_sale,
    brownie,
    cookie,
):
    released = backdate(reserve(buyer, active_sale, [(cookie, 1)])[0], minutes=31)
    payload = {
        "sale_id": str(active_sale.id),
        "client_request_id": str(uuid.uuid4()),
        "items": [{"sale_item_id": str(brownie.id), "quantity": 1}],
    }
    created = buyer_client.post("/api/v1/reservations/", payload, format="json")
    reservation_id = created.json()["id"]
    detail_url = f"/api/v1/reservations/{reservation_id}/"
    release_url = f"/api/v1/seller/reservations/{released.id}/release/"

    responses = [
        created,
        buyer_client.post("/api/v1/reservations/", payload, format="json"),  # 200 idempotente
        buyer_client.get("/api/v1/reservations/me/"),
        buyer_client.get(detail_url),
        seller_client.get(f"/api/v1/seller/sales/{active_sale.id}/reservations/"),
        seller_client.post(release_url, {"reason": "No llegó"}, format="json"),
        buyer_client.post(f"{detail_url}cancel/"),
        # 4xx
        buyer_client.post(f"{detail_url}cancel/"),  # 409 ya cancelada
        other_buyer_client.get(detail_url),  # 404
        buyer_client.post("/api/v1/reservations/", {**payload, "items": []}, format="json"),
        seller_client.post(release_url, {"reason": "otra vez"}, format="json"),  # 409
        other_seller_client.post(release_url, {"reason": "x"}, format="json"),  # 404
        buyer_client.get(f"/api/v1/seller/sales/{active_sale.id}/reservations/"),  # 403
    ]
    statuses = [response.status_code for response in responses]
    assert statuses == [201, 200, 200, 200, 200, 200, 200, 409, 404, 400, 409, 404, 403]

    nonces = {str(value) for value in Reservation.objects.values_list("qr_nonce", flat=True)}
    for response in responses:
        raw = response.content.decode()
        assert "qr_nonce" not in _keys(response.json())
        assert "qr_nonce" not in raw
        assert not any(nonce in raw for nonce in nonces)


def test_qr_nonce_is_not_in_the_openapi_schema():
    schema = SchemaGenerator().get_schema(request=None, public=True)
    assert "qr_nonce" not in json.dumps(schema)


# --- Serializers con campos explícitos -------------------------------------------------------


def test_no_reservation_serializer_uses_all_or_exclude():
    model_serializers = [
        obj
        for _, obj in inspect.getmembers(reservation_serializers, inspect.isclass)
        if issubclass(obj, drf_serializers.ModelSerializer)
        and obj.__module__ == reservation_serializers.__name__
    ]
    assert model_serializers, "No se encontraron ModelSerializers"
    for serializer_class in model_serializers:
        meta = serializer_class.Meta
        assert meta.fields != "__all__", serializer_class
        assert not getattr(meta, "exclude", None), serializer_class
        assert "qr_nonce" not in meta.fields, serializer_class


def test_cancel_deadline_and_release_times_are_derived_not_stored(
    buyer_client, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    body = buyer_client.get(f"/api/v1/reservations/{reservation.id}/").json()
    expected = (active_sale.ends_at - timedelta(minutes=30)).isoformat().replace("+00:00", "Z")
    assert body["cancel_deadline_at"] == expected
