"""Pruebas de notificaciones Web Push (endpoints, preferencias, triggers, dedup y 410 Gone)."""

import base64
import json
import threading
import uuid
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from django.core.management import call_command
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from py_vapid import Vapid
from pywebpush import WebPushException

from apps.accounts.models import User
from apps.core.testing import CRON_SECRET, assert_error, bootstrap_csrf, login, make_client
from apps.notifications.management.commands.generate_vapid_keys import generate_vapid_keypair
from apps.notifications.models import PushSubscription
from apps.notifications.services import notify_sale_active_push, send_push_to_subscriptions
from apps.reservations.services import create_reservation
from apps.sales.models import PaymentMethod, ScheduledSale
from apps.sales.services import (
    adjust_sale_item_stock,
    create_sale,
    create_sale_item,
    publish_sale,
    update_sale,
)
from apps.sellers.models import SellerProfile

CONFIG_URL = "/api/v1/notifications/push/config/"
PREFS_URL = "/api/v1/notifications/push/preferences/"
SUBS_URL = "/api/v1/notifications/push/subscriptions/"
CRON_URL = "/api/v1/cron/sweep/"


def _make_user(email: str, *, verified: bool = True, full_name: str = "Usuario Prueba") -> User:
    user = User.objects.create_user(
        email=email,
        password="Sup3r-Segura-2026!",
        full_name=full_name,
        phone_number="0999999999",
    )
    if verified:
        user.email_verified_at = timezone.now()
        user.save(update_fields=["email_verified_at"])
    return user


def _make_seller(email: str = "vendedor@example.com") -> tuple[User, SellerProfile]:
    user = _make_user(email, full_name="Vendedor UISEK")
    user.uisek_email = "vendedor@uisek.edu.ec"
    user.uisek_email_verified_at = timezone.now()
    user.save(update_fields=["uisek_email", "uisek_email_verified_at"])
    profile = SellerProfile.objects.create(
        user=user,
        venture_name="Café Campus",
        description="Café y snacks artesanales",
    )
    return user, profile


def _sub_payload(
    endpoint: str = "https://fcm.googleapis.com/fcm/send/device-1",
    *,
    p256dh: str = "BOr-test-p256dh-key",
    auth: str = "test-auth-secret",
    **extra,
) -> dict:
    return {
        "endpoint": endpoint,
        "keys": {"p256dh": p256dh, "auth": auth},
        **extra,
    }


def _vapid_settings():
    pub, priv = generate_vapid_keypair()
    return override_settings(
        VAPID_PUBLIC_KEY=pub,
        VAPID_PRIVATE_KEY=priv,
        VAPID_CLAIMS_SUBJECT="mailto:no-reply@utrade-uisek.me",
        PUSH_SEND_SYNC=True,
    )


def test_generate_vapid_keys_command_outputs_valid_keypair():
    out = StringIO()
    call_command("generate_vapid_keys", stdout=out)
    lines = dict(line.split("=", 1) for line in out.getvalue().strip().splitlines())

    pub = lines["VAPID_PUBLIC_KEY"]
    priv = lines["VAPID_PRIVATE_KEY"]
    assert lines["VAPID_CLAIMS_SUBJECT"] == "mailto:no-reply@utrade-uisek.me"
    assert "=" not in pub and "=" not in priv
    assert len(pub) == 87
    assert len(priv) == 43

    # Verifica que `py_vapid` reconstruye la misma clave pública a partir de la privada.
    vapid = Vapid.from_string(priv)
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

    derived_pub = (
        base64.urlsafe_b64encode(
            vapid.public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
        )
        .rstrip(b"=")
        .decode("ascii")
    )
    assert derived_pub == pub


@pytest.mark.django_db
def test_push_config_requires_auth_and_never_exposes_private_key(logged_client):
    anon_client = make_client()
    assert_error(anon_client.get(CONFIG_URL), 403, "NOT_AUTHENTICATED")

    with CaptureQueriesContext(connection) as ctx:
        resp = logged_client.get(CONFIG_URL)
    assert resp.status_code == 200
    assert resp.json() == {"enabled": False, "public_key": ""}
    assert all(
        not q["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for q in ctx
    )

    pub, priv = generate_vapid_keypair()
    with override_settings(VAPID_PUBLIC_KEY=pub, VAPID_PRIVATE_KEY=priv):
        resp_enabled = logged_client.get(CONFIG_URL)
    assert resp_enabled.status_code == 200
    assert resp_enabled.json() == {"enabled": True, "public_key": pub}
    assert priv not in resp_enabled.content.decode()


@pytest.mark.django_db
def test_subscription_lifecycle_reassignment_preferences_and_delete(logged_client, user):
    # Sin suscripciones: preferencias por defecto y contador 0.
    prefs_resp = logged_client.get(PREFS_URL)
    assert prefs_resp.status_code == 200
    assert prefs_resp.json() == {
        "notify_new_reservations": True,
        "notify_active_sales": True,
        "active_subscriptions_count": 0,
    }

    # Rechaza endpoint HTTP no localhost.
    bad_resp = logged_client.post(
        SUBS_URL, _sub_payload("http://insecure.example.com/push/1"), format="json"
    )
    assert_error(bad_resp, 400, "VALIDATION_ERROR")

    # Localhost HTTP solo permitido con DEBUG=True.
    with override_settings(DEBUG=False):
        resp_no_debug = logged_client.post(
            SUBS_URL, _sub_payload("http://localhost:9000/push/1"), format="json"
        )
        assert_error(resp_no_debug, 400, "VALIDATION_ERROR")
    with override_settings(DEBUG=True):
        resp_debug = logged_client.post(
            SUBS_URL, _sub_payload("http://localhost:9000/push/1"), format="json"
        )
        assert resp_debug.status_code == 201

    # Alta HTTPS normal.
    endpoint_1 = "https://fcm.googleapis.com/fcm/send/sub-1"
    create_resp = logged_client.post(SUBS_URL, _sub_payload(endpoint_1), format="json")
    assert create_resp.status_code == 201
    assert create_resp.json()["endpoint"] == endpoint_1
    assert create_resp.json()["notify_new_reservations"] is True
    assert create_resp.json()["notify_active_sales"] is True

    # PATCH preferencias actualiza todas las suscripciones del usuario.
    patch_resp = logged_client.patch(
        PREFS_URL,
        {"notify_active_sales": False, "notify_new_reservations": True},
        format="json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json() == {
        "notify_new_reservations": True,
        "notify_active_sales": False,
        "active_subscriptions_count": 2,
    }
    assert list(
        PushSubscription.objects.filter(user=user).values_list("notify_active_sales", flat=True)
    ) == [False, False]

    # Una nueva suscripción del mismo usuario sin flags explícitos hereda sus preferencias.
    endpoint_2 = "https://updates.push.services.mozilla.com/wpush/v2/sub-2"
    create_resp_2 = logged_client.post(SUBS_URL, _sub_payload(endpoint_2), format="json")
    assert create_resp_2.status_code == 201
    assert create_resp_2.json()["notify_active_sales"] is False

    # Reasignación: otro usuario en el mismo navegador registra endpoint_1.
    other_user = _make_user("otro@example.com", full_name="Otro Usuario")
    other_client = bootstrap_csrf(make_client())
    assert login(other_client, email=other_user.email).status_code == 200
    reassign_resp = other_client.post(SUBS_URL, _sub_payload(endpoint_1), format="json")
    assert reassign_resp.status_code == 200
    assert PushSubscription.objects.get(endpoint=endpoint_1).user_id == other_user.id

    # El usuario anterior ya no puede borrar la suscripción reasignada a other_user.
    del_other = logged_client.delete(SUBS_URL, {"endpoint": endpoint_1}, format="json")
    assert del_other.status_code == 204
    assert PushSubscription.objects.filter(endpoint=endpoint_1, user=other_user).exists()

    # Borrado por query param (idempotente) y por JSON body.
    del_qs = other_client.delete(f"{SUBS_URL}?endpoint={endpoint_1}")
    assert del_qs.status_code == 204
    assert not PushSubscription.objects.filter(endpoint=endpoint_1).exists()
    # Repetir DELETE es idempotente (204).
    assert other_client.delete(f"{SUBS_URL}?endpoint={endpoint_1}").status_code == 204

    del_body = logged_client.delete(SUBS_URL, {"endpoint": endpoint_2}, format="json")
    assert del_body.status_code == 204
    assert not PushSubscription.objects.filter(endpoint=endpoint_2).exists()


@pytest.mark.django_db
def test_new_reservation_sends_push_to_seller_only_when_opted_in(
    django_capture_on_commit_callbacks,
):
    seller_user, seller_profile = _make_seller()
    buyer = _make_user("comprador@example.com", full_name="Comprador")

    now = timezone.now()
    sale = create_sale(
        seller_profile,
        title="Empanadas de verde",
        location_text="Patio central",
        starts_at=now - timedelta(minutes=10),
        ends_at=now + timedelta(hours=2),
        accepted_payment_methods=[PaymentMethod.CASH],
    )
    item = create_sale_item(
        seller_profile,
        sale.id,
        name="Empanada de queso",
        unit_price=Decimal("5.00"),
        initial_stock=10,
    )
    publish_sale(seller_profile, sale.id)

    sub_enabled = PushSubscription.objects.create(
        user=seller_user,
        endpoint="https://fcm.googleapis.com/fcm/send/seller-on",
        p256dh="seller-p256dh-on",
        auth="seller-auth-on",
        notify_new_reservations=True,
    )
    PushSubscription.objects.create(
        user=seller_user,
        endpoint="https://fcm.googleapis.com/fcm/send/seller-off",
        p256dh="seller-p256dh-off",
        auth="seller-auth-off",
        notify_new_reservations=False,
    )

    request_id = uuid.uuid4()
    with _vapid_settings(), patch("apps.notifications.services.webpush") as mock_webpush:
        with django_capture_on_commit_callbacks(execute=True):
            reservation, created = create_reservation(
                buyer,
                sale_id=sale.id,
                items=[{"sale_item_id": item.id, "quantity": 2}],
                client_request_id=request_id,
            )
        assert created is True
        assert mock_webpush.call_count == 1
        call_kwargs = mock_webpush.call_args.kwargs
        assert call_kwargs["subscription_info"]["endpoint"] == sub_enabled.endpoint
        assert call_kwargs["timeout"] == 5
        payload = json.loads(call_kwargs["data"])
        assert payload == {
            "title": "Nueva reserva · Empanadas de verde",
            "body": f"2 productos · $10.00 · Código {reservation.public_code}",
            "url": f"/seller/sales/{sale.id}?tab=reservations",
            "tag": f"reservation-{reservation.id}",
        }

        # Reintento idempotente con el mismo client_request_id NO reenvía push.
        with django_capture_on_commit_callbacks(execute=True):
            _, created_again = create_reservation(
                buyer,
                sale_id=sale.id,
                items=[{"sale_item_id": item.id, "quantity": 2}],
                client_request_id=request_id,
            )
        assert created_again is False
        assert mock_webpush.call_count == 1


@pytest.mark.django_db
def test_sale_active_push_excludes_seller_and_prevents_duplicates(
    django_capture_on_commit_callbacks,
):
    seller_user, seller_profile = _make_seller()
    buyer_on = _make_user("buyer-on@example.com")
    buyer_off = _make_user("buyer-off@example.com")

    PushSubscription.objects.create(
        user=seller_user,
        endpoint="https://fcm.googleapis.com/fcm/send/seller-self",
        p256dh="k1",
        auth="a1",
        notify_active_sales=True,
    )
    sub_buyer = PushSubscription.objects.create(
        user=buyer_on,
        endpoint="https://fcm.googleapis.com/fcm/send/buyer-on",
        p256dh="k2",
        auth="a2",
        notify_active_sales=True,
    )
    PushSubscription.objects.create(
        user=buyer_off,
        endpoint="https://fcm.googleapis.com/fcm/send/buyer-off",
        p256dh="k3",
        auth="a3",
        notify_active_sales=False,
    )

    now = timezone.now()
    sale = create_sale(
        seller_profile,
        title="Brownies caseros",
        location_text="Entrada Biblioteca",
        starts_at=now - timedelta(minutes=5),
        ends_at=now + timedelta(hours=2),
        accepted_payment_methods=[PaymentMethod.CASH],
    )
    item = create_sale_item(
        seller_profile,
        sale.id,
        name="Brownie clásico",
        unit_price=Decimal("2.50"),
        initial_stock=12,
    )

    with _vapid_settings(), patch("apps.notifications.services.webpush") as mock_webpush:
        with django_capture_on_commit_callbacks(execute=True):
            publish_sale(seller_profile, sale.id)

        sale.refresh_from_db()
        assert sale.active_push_sent_at is not None
        assert mock_webpush.call_count == 1
        call_kwargs = mock_webpush.call_args.kwargs
        assert call_kwargs["subscription_info"]["endpoint"] == sub_buyer.endpoint
        payload = json.loads(call_kwargs["data"])
        assert payload == {
            "title": "Venta activa en el campus",
            "body": "Brownies caseros · Café Campus · Entrada Biblioteca",
            "url": f"/sales/{sale.id}",
            "tag": f"sale-active-{sale.id}",
        }

        # Editar la venta, ajustar stock o re-invocar el servicio jamás reenvía el push.
        with django_capture_on_commit_callbacks(execute=True):
            update_sale(seller_profile, sale.id, title="Brownies caseros editado")
            adjust_sale_item_stock(seller_profile, sale.id, item.id, delta=3)
        assert notify_sale_active_push(sale.id) is False
        assert mock_webpush.call_count == 1


@pytest.mark.django_db
def test_upcoming_sale_notifies_once_when_cron_sweep_detects_active(
    django_capture_on_commit_callbacks,
):
    _, seller_profile = _make_seller("seller-cron@example.com")
    buyer = _make_user("buyer-cron@example.com")
    PushSubscription.objects.create(
        user=buyer,
        endpoint="https://fcm.googleapis.com/fcm/send/buyer-cron",
        p256dh="kc",
        auth="ac",
        notify_active_sales=True,
    )

    now = timezone.now()
    sale = create_sale(
        seller_profile,
        title="Sánduches de pollo",
        location_text="Bloque B",
        starts_at=now + timedelta(hours=1),
        ends_at=now + timedelta(hours=3),
        accepted_payment_methods=[PaymentMethod.CASH],
    )
    create_sale_item(
        seller_profile,
        sale.id,
        name="Sánduche",
        unit_price=Decimal("3.00"),
        initial_stock=8,
    )

    with _vapid_settings(), patch("apps.notifications.services.webpush") as mock_webpush:
        with django_capture_on_commit_callbacks(execute=True):
            publish_sale(seller_profile, sale.id)
        sale.refresh_from_db()
        assert sale.active_push_sent_at is None
        assert mock_webpush.call_count == 0

        # Simula que llegó starts_at y el cron ejecuta el barrido.
        ScheduledSale.objects.filter(pk=sale.pk).update(starts_at=now - timedelta(minutes=2))
        cron_client = make_client(proxy=False)
        cron_client.defaults["HTTP_X_CRON_SECRET"] = CRON_SECRET

        resp1 = cron_client.post(CRON_URL)
        assert resp1.status_code == 200
        sale.refresh_from_db()
        assert sale.active_push_sent_at is not None
        assert mock_webpush.call_count == 1

        # Segundo barrido no duplica.
        resp2 = cron_client.post(CRON_URL)
        assert resp2.status_code == 200
        assert mock_webpush.call_count == 1


@pytest.mark.django_db
def test_expired_410_and_404_subscriptions_are_deleted_automatically(user):
    sub_gone = PushSubscription.objects.create(
        user=user,
        endpoint="https://fcm.googleapis.com/fcm/send/gone-410",
        p256dh="k-gone",
        auth="a-gone",
    )
    sub_missing = PushSubscription.objects.create(
        user=user,
        endpoint="https://fcm.googleapis.com/fcm/send/missing-404",
        p256dh="k-404",
        auth="a-404",
    )
    sub_ok = PushSubscription.objects.create(
        user=user,
        endpoint="https://fcm.googleapis.com/fcm/send/valid-201",
        p256dh="k-ok",
        auth="a-ok",
    )

    def fake_webpush(*, subscription_info, **kwargs):
        endpoint = subscription_info["endpoint"]
        if endpoint == sub_gone.endpoint:
            raise WebPushException("Gone", response=SimpleNamespace(status_code=410))
        if endpoint == sub_missing.endpoint:
            raise WebPushException("Not Found", response=SimpleNamespace(status_code=404))
        return MagicMock(status_code=201)

    with _vapid_settings(), patch("apps.notifications.services.webpush", side_effect=fake_webpush):
        send_push_to_subscriptions(
            [sub_gone, sub_missing, sub_ok],
            title="Prueba",
            body="Mensaje de prueba",
            url="/",
            tag="test-cleanup",
        )

    assert not PushSubscription.objects.filter(pk=sub_gone.pk).exists()
    assert not PushSubscription.objects.filter(pk=sub_missing.pk).exists()
    assert PushSubscription.objects.filter(pk=sub_ok.pk).exists()


@pytest.mark.django_db
def test_async_thread_dispatch_runs_when_sync_flag_is_false(user):
    sub = PushSubscription.objects.create(
        user=user,
        endpoint="https://fcm.googleapis.com/fcm/send/async-1",
        p256dh="k-async",
        auth="a-async",
    )
    done = threading.Event()
    pub, priv = generate_vapid_keypair()

    def fake_webpush(**kwargs):
        done.set()

    with (
        override_settings(
            VAPID_PUBLIC_KEY=pub,
            VAPID_PRIVATE_KEY=priv,
            VAPID_CLAIMS_SUBJECT="mailto:no-reply@utrade-uisek.me",
            PUSH_SEND_SYNC=False,
        ),
        patch("apps.notifications.services.webpush", side_effect=fake_webpush),
    ):
        send_push_to_subscriptions(
            [sub],
            title="Async",
            body="Enviado en hilo daemon",
            url="/",
            tag="async-test",
        )
        assert done.wait(timeout=3.0)
