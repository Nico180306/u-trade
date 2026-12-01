"""Pruebas de código QR firmado HMAC y validación presencial de entrega en PostgreSQL 16.

Cubre:
- Módulo criptográfico (`qr.py`): generación, parseo y verificación en tiempo constante.
- `GET /api/v1/reservations/{id}/qr/`: pureza (0 escrituras), privacidad (`qr_nonce` ausente),
  propiedad y estado `CONFIRMED`.
- `POST /api/v1/seller/reservations/validate-pickup/`: entrega por QR en `ACTIVE` y `RECONCILING`,
  entrega por código manual normalizado, permisos/CSRF, anti-enumeración (`400 QR_INVALID_SIGNATURE`
  antes que `403 QR_INVALID_OWNER`), errores de fase/estado y `409 ALREADY_DELIVERED`.
- Concurrencia real (`TransactionTestCase`, 2 hilos, `threading.Barrier` y `connections.close_all`).
"""

import json
import threading
import uuid
from collections import Counter
from datetime import timedelta

import pytest
from django.db import connection, connections
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.core.models import AuditLog
from apps.core.testing import assert_error, make_client, write_statements
from apps.reservations import qr
from apps.reservations.models import ReservationStatus
from apps.reservations.tests.conftest import (
    _client_for,
    _make_buyer,
    _make_seller,
    active_sale_times,
    reserve,
)
from apps.sales.models import SaleItem, SaleStatus, ScheduledSale
from apps.sellers.models import SellerProfile

pytestmark = pytest.mark.django_db

VALIDATE_PICKUP_URL = "/api/v1/seller/reservations/validate-pickup/"
THREAD_TIMEOUT = 30


def qr_url(reservation_id) -> str:
    return f"/api/v1/reservations/{reservation_id}/qr/"


def _tamper_signature(payload: str) -> str:
    prefix, version, res_id, sig = payload.split(":")
    flipped = ("A" if sig[0] != "A" else "B") + sig[1:]
    return f"{prefix}:{version}:{res_id}:{flipped}"


def _keys(data) -> set[str]:
    if isinstance(data, dict):
        return set(data) | {k for v in data.values() for k in _keys(v)}
    if isinstance(data, list):
        return {k for v in data for k in _keys(v)}
    return set()


# --- Módulo criptográfico (qr.py) ------------------------------------------------------------


def test_qr_build_parse_and_verify_roundtrip(buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    payload = qr.build_qr_payload(reservation)

    parts = payload.split(":")
    assert len(parts) == 4
    assert (parts[0], parts[1], parts[2]) == ("UTRADE", "v1", str(reservation.id))
    assert str(reservation.qr_nonce) not in payload

    parsed_id, signature = qr.parse_qr_payload(payload)
    assert parsed_id == reservation.id
    assert qr.verify_reservation_qr(reservation, signature) is True
    assert qr.verify_reservation_qr(reservation, _tamper_signature(payload).split(":")[3]) is False


@pytest.mark.parametrize(
    "bad_payload",
    [
        "",
        "   ",
        "OTHER:v1:00000000-0000-0000-0000-000000000000:sig",
        "UTRADE:v2:00000000-0000-0000-0000-000000000000:sig",
        "UTRADE:v1:not-a-uuid:sig",
        f"UTRADE:v1:{uuid.uuid4()}:",
        f"UTRADE:v1:{uuid.uuid4()}:extra:sig",
        f"UTRADE:v1:{uuid.uuid4()}:sig with space",
        f"UTRADE:v1:{uuid.uuid4()}:sig+invalid=",
    ],
)
def test_parse_qr_payload_rejects_malformed_inputs(bad_payload):
    with pytest.raises(DomainError) as exc:
        qr.parse_qr_payload(bad_payload)
    assert (exc.value.code, exc.value.status_code) == ("QR_INVALID_FORMAT", 400)


# --- GET /api/v1/reservations/{id}/qr/ -------------------------------------------------------


def test_get_qr_owner_confirmed_is_200_pure_and_hides_qr_nonce(
    buyer_client, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])

    with CaptureQueriesContext(connection) as ctx:
        response = buyer_client.get(qr_url(reservation.id))

    assert response.status_code == 200, response.content
    assert write_statements(ctx) == []

    body = response.json()
    assert set(body.keys()) == {"reservation_id", "public_code", "qr_payload", "server_time"}
    assert body["reservation_id"] == str(reservation.id)
    assert body["public_code"] == reservation.public_code
    assert body["qr_payload"].startswith(f"UTRADE:v1:{reservation.id}:")
    assert body["qr_payload"] == qr.build_qr_payload(reservation)
    assert body["server_time"].endswith("Z")

    raw = response.content.decode()
    assert "qr_nonce" not in raw
    assert "qr_nonce" not in _keys(body)
    assert str(reservation.qr_nonce) not in raw


def test_get_qr_other_user_or_unknown_is_404(other_buyer_client, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    assert_error(other_buyer_client.get(qr_url(reservation.id)), 404, "NOT_FOUND")
    assert_error(other_buyer_client.get(qr_url(uuid.uuid4())), 404, "NOT_FOUND")


@pytest.mark.parametrize(
    ("res_status", "extra"),
    [
        (ReservationStatus.CANCELLED_BY_BUYER, {"cancelled_at": True}),
        (
            ReservationStatus.CANCELLED_BY_SELLER,
            {"cancelled_at": True, "cancellation_reason": "No llegó"},
        ),
        (ReservationStatus.DELIVERED, {"delivered_at": True}),
        (ReservationStatus.NO_SHOW, {}),
    ],
)
def test_get_qr_non_confirmed_reservation_returns_409(
    res_status, extra, buyer_client, buyer, active_sale, brownie, make_reservation
):
    now = timezone.now()
    kwargs = {k: (now if v is True else v) for k, v in extra.items()}
    reservation = make_reservation(active_sale, buyer, [(brownie, 1)], status=res_status, **kwargs)

    response = buyer_client.get(qr_url(reservation.id))
    assert_error(response, 409, "RESERVATION_NOT_CONFIRMED")
    assert response.json()["details"]["status"] == res_status
    raw = response.content.decode()
    assert "qr_nonce" not in raw
    assert str(reservation.qr_nonce) not in raw


def test_qr_endpoints_require_authentication_proxy_seller_and_csrf(
    buyer_client, seller_client, seller_profile, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    payload = {"qr_payload": qr.build_qr_payload(reservation)}

    anon = make_client()
    assert_error(anon.get(qr_url(reservation.id)), 403, "NOT_AUTHENTICATED")
    assert_error(anon.post(VALIDATE_PICKUP_URL, payload, format="json"), 403, "NOT_AUTHENTICATED")

    no_proxy = make_client(proxy=False)
    assert_error(no_proxy.get(qr_url(reservation.id)), 403, "FORBIDDEN_PROXY")

    # Comprador no vendedor no puede validar entregas.
    assert_error(
        buyer_client.post(VALIDATE_PICKUP_URL, payload, format="json"), 403, "NOT_A_SELLER"
    )

    # Sin token CSRF se rechaza.
    csrf_token = seller_client.defaults.pop("HTTP_X_CSRFTOKEN")
    assert_error(
        seller_client.post(VALIDATE_PICKUP_URL, payload, format="json"), 403, "CSRF_FAILED"
    )
    seller_client.defaults["HTTP_X_CSRFTOKEN"] = csrf_token

    # Vendedor desactivado -> 403 NOT_A_SELLER.
    SellerProfile.objects.filter(pk=seller_profile.pk).update(is_active=False)
    assert_error(
        seller_client.post(VALIDATE_PICKUP_URL, payload, format="json"), 403, "NOT_A_SELLER"
    )


# --- POST /api/v1/seller/reservations/validate-pickup/ (flujos felices) ----------------------


def test_validate_pickup_by_qr_in_active_phase_delivers_and_audits(
    buyer_client, seller_client, seller_profile, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 2)])
    qr_payload = buyer_client.get(qr_url(reservation.id)).json()["qr_payload"]

    response = seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": qr_payload}, format="json")
    assert response.status_code == 200, response.content

    body = response.json()
    assert body["id"] == str(reservation.id)
    assert body["public_code"] == reservation.public_code
    assert body["status"] == ReservationStatus.DELIVERED
    assert body["delivered_at"] is not None and body["delivered_at"].endswith("Z")
    assert body["server_time"].endswith("Z")
    assert body["buyer"] == {"full_name": buyer.full_name}
    assert body["can_release"] is False

    raw = response.content.decode()
    assert "qr_nonce" not in raw and "qr_nonce" not in _keys(body)
    assert str(reservation.qr_nonce) not in raw
    assert buyer.email not in raw and buyer.phone_number not in raw

    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.DELIVERED
    assert reservation.delivered_by_id == seller_profile.user_id
    assert reservation.delivered_at is not None

    audit = AuditLog.objects.get(entity_id=reservation.id, action="RESERVATION_DELIVERED")
    assert audit.actor_id == seller_profile.user_id
    assert audit.entity_type == "Reservation"
    assert audit.metadata == {"sale_id": str(active_sale.id), "method": "qr"}
    assert str(reservation.qr_nonce) not in json.dumps(audit.metadata)


def test_validate_pickup_by_qr_in_reconciling_phase_succeeds(
    seller_client, seller_profile, buyer, make_sale, make_item, make_reservation
):
    now = timezone.now()
    reconciling_sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=3),
        ends_at=now - timedelta(hours=1),  # ends_at + 1 h (dentro de la ventana de 2 h)
    )
    item = make_item(reconciling_sale)
    reservation = make_reservation(reconciling_sale, buyer, [(item, 1)])

    response = seller_client.post(
        VALIDATE_PICKUP_URL,
        {"qr_payload": qr.build_qr_payload(reservation)},
        format="json",
    )
    assert response.status_code == 200, response.content
    assert response.json()["status"] == ReservationStatus.DELIVERED
    assert response.json()["delivered_at"] is not None

    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.DELIVERED
    assert reservation.delivered_by_id == seller_profile.user_id
    audit = AuditLog.objects.get(entity_id=reservation.id, action="RESERVATION_DELIVERED")
    assert audit.metadata == {"sale_id": str(reconciling_sale.id), "method": "qr"}


def test_validate_pickup_by_manual_code_normalizes_case_and_whitespace(
    seller_client, seller_profile, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    messy_code = f"  {reservation.public_code.lower()}  "

    response = seller_client.post(
        VALIDATE_PICKUP_URL,
        {"sale_id": str(active_sale.id), "public_code": messy_code},
        format="json",
    )
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["status"] == ReservationStatus.DELIVERED
    assert body["delivered_at"] is not None
    assert "qr_nonce" not in response.content.decode()
    assert str(reservation.qr_nonce) not in response.content.decode()

    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.DELIVERED
    assert reservation.delivered_by_id == seller_profile.user_id
    audit = AuditLog.objects.get(entity_id=reservation.id, action="RESERVATION_DELIVERED")
    assert audit.metadata == {"sale_id": str(active_sale.id), "method": "manual_code"}


# --- POST /api/v1/seller/reservations/validate-pickup/ (errores y seguridad) -----------------


def test_validate_pickup_tampered_signature_returns_400_for_own_and_other_seller(
    seller_client, other_seller_client, buyer, active_sale, brownie
):
    """Firma alterada -> 400 QR_INVALID_SIGNATURE incluso si la reserva es de otro vendedor
    (impide enumeración de UUIDs de otras tiendas con firmas falsas)."""
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    tampered = _tamper_signature(qr.build_qr_payload(reservation))

    assert_error(
        seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": tampered}, format="json"),
        400,
        "QR_INVALID_SIGNATURE",
    )
    assert_error(
        other_seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": tampered}, format="json"),
        400,
        "QR_INVALID_SIGNATURE",
    )
    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED


def test_validate_pickup_valid_qr_of_other_seller_returns_403_without_leaking_data(
    other_seller_client, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    valid_qr = qr.build_qr_payload(reservation)

    response = other_seller_client.post(
        VALIDATE_PICKUP_URL, {"qr_payload": valid_qr}, format="json"
    )
    assert_error(response, 403, "QR_INVALID_OWNER")

    raw = response.content.decode()
    assert buyer.full_name not in raw
    assert reservation.public_code not in raw
    assert active_sale.title not in raw
    assert str(reservation.qr_nonce) not in raw
    assert "qr_nonce" not in raw

    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED


def test_validate_pickup_invalid_qr_format_and_unknown_uuid(seller_client):
    assert_error(
        seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": "NOT_A_QR"}, format="json"),
        400,
        "QR_INVALID_FORMAT",
    )
    unknown_qr = f"UTRADE:v1:{uuid.uuid4()}:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    assert_error(
        seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": unknown_qr}, format="json"),
        404,
        "NOT_FOUND",
    )


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"qr_payload": ""},
        {"qr_payload": "   "},
        {"sale_id": str(uuid.uuid4())},
        {"public_code": "UT-ABC234"},
        {"sale_id": str(uuid.uuid4()), "public_code": "   "},
        {"qr_payload": "UTRADE:v1:abc:def", "sale_id": str(uuid.uuid4())},
        {"qr_payload": "UTRADE:v1:abc:def", "public_code": "UT-ABC234"},
        {
            "qr_payload": "UTRADE:v1:abc:def",
            "sale_id": str(uuid.uuid4()),
            "public_code": "UT-ABC234",
        },
    ],
)
def test_validate_pickup_invalid_input_combinations_return_400_validation_error(
    body, seller_client
):
    assert_error(
        seller_client.post(VALIDATE_PICKUP_URL, body, format="json"),
        400,
        "VALIDATION_ERROR",
    )


def test_validate_pickup_manual_code_not_found_and_other_seller_sale(
    seller_client, other_seller_client, active_sale
):
    assert_error(
        seller_client.post(
            VALIDATE_PICKUP_URL,
            {"sale_id": str(active_sale.id), "public_code": "UT-ZZZZZZ"},
            format="json",
        ),
        404,
        "PICKUP_CODE_NOT_FOUND",
    )
    assert_error(
        other_seller_client.post(
            VALIDATE_PICKUP_URL,
            {"sale_id": str(active_sale.id), "public_code": "UT-ZZZZZZ"},
            format="json",
        ),
        404,
        "NOT_FOUND",
    )


@pytest.mark.parametrize("scenario", ["upcoming", "closed", "draft", "cancelled"])
def test_validate_pickup_rejects_non_deliverable_sale_phases(
    scenario, seller_client, seller_profile, buyer, make_sale, make_item, make_reservation
):
    now = timezone.now()
    sale_kwargs = {
        "upcoming": {
            "status": SaleStatus.PUBLISHED,
            "starts_at": now + timedelta(hours=1),
            "ends_at": now + timedelta(hours=3),
        },
        "closed": {
            "status": SaleStatus.PUBLISHED,
            "starts_at": now - timedelta(hours=5),
            "ends_at": now - timedelta(hours=2, minutes=1),
        },
        "draft": {
            "status": SaleStatus.DRAFT,
            "starts_at": now - timedelta(hours=1),
            "ends_at": now + timedelta(hours=2),
        },
        "cancelled": {
            "status": SaleStatus.CANCELLED,
            "starts_at": now - timedelta(hours=1),
            "ends_at": now + timedelta(hours=2),
        },
    }[scenario]
    sale = make_sale(seller_profile, **sale_kwargs)
    item = make_item(sale)
    reservation = make_reservation(sale, buyer, [(item, 1)])

    response = seller_client.post(
        VALIDATE_PICKUP_URL,
        {"qr_payload": qr.build_qr_payload(reservation)},
        format="json",
    )
    assert_error(response, 409, "SALE_PHASE_INVALID")
    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED


@pytest.mark.parametrize(
    ("res_status", "extra"),
    [
        (ReservationStatus.CANCELLED_BY_BUYER, {"cancelled_at": True}),
        (
            ReservationStatus.CANCELLED_BY_SELLER,
            {"cancelled_at": True, "cancellation_reason": "Motivo"},
        ),
        (ReservationStatus.NO_SHOW, {}),
    ],
)
def test_validate_pickup_non_confirmed_reservation_returns_409(
    res_status, extra, seller_client, buyer, active_sale, brownie, make_reservation
):
    now = timezone.now()
    kwargs = {k: (now if v is True else v) for k, v in extra.items()}
    reservation = make_reservation(active_sale, buyer, [(brownie, 1)], status=res_status, **kwargs)

    response = seller_client.post(
        VALIDATE_PICKUP_URL,
        {"qr_payload": qr.build_qr_payload(reservation)},
        format="json",
    )
    assert_error(response, 409, "RESERVATION_NOT_CONFIRMED")
    assert response.json()["details"]["status"] == res_status


def test_validate_pickup_second_scan_returns_409_already_delivered_with_delivered_at(
    seller_client, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    qr_payload = qr.build_qr_payload(reservation)

    first = seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": qr_payload}, format="json")
    assert first.status_code == 200
    expected_delivered_at = first.json()["delivered_at"]

    second_qr = seller_client.post(VALIDATE_PICKUP_URL, {"qr_payload": qr_payload}, format="json")
    assert_error(second_qr, 409, "ALREADY_DELIVERED")
    assert second_qr.json()["details"]["delivered_at"] == expected_delivered_at
    assert str(reservation.qr_nonce) not in second_qr.content.decode()

    second_manual = seller_client.post(
        VALIDATE_PICKUP_URL,
        {"sale_id": str(active_sale.id), "public_code": reservation.public_code},
        format="json",
    )
    assert_error(second_manual, 409, "ALREADY_DELIVERED")
    assert second_manual.json()["details"]["delivered_at"] == expected_delivered_at


# --- Concurrencia real en PostgreSQL 16 (TransactionTestCase + 2 hilos + Barrier) ------------


class PickupConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.seller = _make_seller("qr-concurrent@example.com", "Entregas Concurrentes")
        self.sale = ScheduledSale.objects.create(
            seller=self.seller,
            title="Venta QR concurrente",
            location_text="Patio central",
            accepted_payment_methods=["CASH"],
            **active_sale_times(),
        )
        self.item = SaleItem.objects.create(
            sale=self.sale,
            name="Empanada",
            unit_price="1.25",
            initial_stock=10,
            available_stock=10,
            max_per_buyer=5,
        )
        self.buyer = _make_buyer("qr-buyer@example.com")
        self.reservation, _ = reserve(self.buyer, self.sale, [(self.item, 2)])
        self.qr_payload = qr.build_qr_payload(self.reservation)

    def test_two_concurrent_qr_scans_deliver_once_and_return_one_200_and_one_409(self):
        clients = [_client_for(self.seller.user.email), _client_for(self.seller.user.email)]
        barrier = threading.Barrier(2)
        results: list[tuple[str, object] | None] = [None, None]

        def worker(index: int):
            try:
                barrier.wait(timeout=THREAD_TIMEOUT)
                response = clients[index].post(
                    VALIDATE_PICKUP_URL,
                    {"qr_payload": self.qr_payload},
                    format="json",
                )
                results[index] = ("http", (response.status_code, response.json()))
            except Exception as exc:
                results[index] = ("exception", repr(exc))
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker, args=(i,), daemon=True) for i in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=THREAD_TIMEOUT)

        self.assertFalse(any(t.is_alive() for t in threads), "Un hilo no terminó (¿bloqueo?)")
        self.assertTrue(all(r is not None for r in results))
        exceptions = [r for r in results if r and r[0] == "exception"]
        self.assertEqual(exceptions, [], f"Excepción inesperada / deadlock: {exceptions}")

        http_outcomes = [r[1] for r in results if r is not None]
        status_counts = Counter(code for code, _ in http_outcomes)
        self.assertEqual(status_counts, Counter({200: 1, 409: 1}))

        conflict_body = next(body for code, body in http_outcomes if code == 409)
        success_body = next(body for code, body in http_outcomes if code == 200)
        self.assertEqual(conflict_body["code"], "ALREADY_DELIVERED")
        self.assertEqual(conflict_body["details"]["delivered_at"], success_body["delivered_at"])

        self.reservation.refresh_from_db()
        self.assertEqual(self.reservation.status, ReservationStatus.DELIVERED)
        self.assertEqual(self.reservation.delivered_by_id, self.seller.user_id)
        self.assertIsNotNone(self.reservation.delivered_at)
        self.assertEqual(
            AuditLog.objects.filter(
                entity_id=self.reservation.id, action="RESERVATION_DELIVERED"
            ).count(),
            1,
        )
