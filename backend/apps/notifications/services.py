"""Casos de uso y envío no bloqueante de notificaciones Web Push (Reglas 1 y 3)."""

import functools
import json
import logging
import threading
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any
from urllib.parse import urlparse

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils import timezone
from pywebpush import WebPushException, webpush

from apps.accounts.models import User
from apps.core.exceptions import DomainError
from apps.notifications import selectors
from apps.notifications.models import PushSubscription
from apps.notifications.selectors import push_is_configured
from apps.sales.models import SaleItem, SalePhase, SaleStatus, ScheduledSale
from apps.sales.selectors import sale_phase

logger = logging.getLogger(__name__)

PUSH_REQUEST_TIMEOUT_SECONDS = 5
_EXPIRED_STATUS_CODES = (404, 410)
_LOCALHOST_HOSTS = frozenset({"localhost", "127.0.0.1"})


@dataclass(frozen=True, slots=True)
class PushTarget:
    """Instantánea inmutable de una suscripción para envío fuera de la transacción."""

    id: uuid.UUID
    endpoint: str
    p256dh: str
    auth: str


def _validation_error(field: str, message: str) -> DomainError:
    return DomainError(
        "VALIDATION_ERROR",
        "Los datos enviados no son válidos.",
        details={field: [message]},
    )


def _validate_endpoint(endpoint: str) -> str:
    cleaned = (endpoint or "").strip()
    if not cleaned:
        raise _validation_error("endpoint", "Indica el endpoint de la suscripción.")
    if len(cleaned) > 500:
        raise _validation_error("endpoint", "El endpoint no puede superar los 500 caracteres.")
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    hostname = (parsed.hostname or "").lower()
    if not parsed.netloc or not hostname:
        raise _validation_error("endpoint", "Ingresa una URL válida para el endpoint.")
    if scheme == "https":
        return cleaned
    if scheme == "http" and settings.DEBUG and hostname in _LOCALHOST_HOSTS:
        return cleaned
    raise _validation_error("endpoint", "El endpoint de notificaciones debe usar HTTPS.")


def _validate_key(value: str, field: str) -> str:
    cleaned = (value or "").strip()
    if not cleaned:
        raise _validation_error(field, "Este campo es obligatorio.")
    if len(cleaned) > 255:
        raise _validation_error(field, "No puede superar los 255 caracteres.")
    return cleaned


def upsert_push_subscription(
    user: User,
    *,
    endpoint: str,
    p256dh: str,
    auth: str,
    user_agent: str = "",
    notify_new_reservations: bool | None = None,
    notify_active_sales: bool | None = None,
) -> tuple[PushSubscription, bool]:
    """Registra o actualiza una suscripción por endpoint, reasignándola al usuario actual."""
    clean_endpoint = _validate_endpoint(endpoint)
    clean_p256dh = _validate_key(p256dh, "keys.p256dh")
    clean_auth = _validate_key(auth, "keys.auth")
    clean_ua = (user_agent or "").strip()[:255]

    with transaction.atomic():
        if notify_new_reservations is None or notify_active_sales is None:
            existing = (
                PushSubscription.objects.filter(user=user)
                .order_by("-updated_at", "-created_at")
                .first()
            )
            default_reservations = (
                existing.notify_new_reservations if existing is not None else True
            )
            default_sales = existing.notify_active_sales if existing is not None else True
        else:
            default_reservations = True
            default_sales = True

        eff_reservations = (
            default_reservations if notify_new_reservations is None else notify_new_reservations
        )
        eff_sales = default_sales if notify_active_sales is None else notify_active_sales

        subscription, created = PushSubscription.objects.update_or_create(
            endpoint=clean_endpoint,
            defaults={
                "user": user,
                "p256dh": clean_p256dh,
                "auth": clean_auth,
                "user_agent": clean_ua,
                "notify_new_reservations": eff_reservations,
                "notify_active_sales": eff_sales,
            },
        )
    return subscription, created


def update_push_preferences(
    user: User,
    *,
    notify_new_reservations: bool | None = None,
    notify_active_sales: bool | None = None,
) -> dict[str, object]:
    """Actualiza las preferencias push en todas las suscripciones del usuario actual."""
    updates: dict[str, object] = {}
    if notify_new_reservations is not None:
        updates["notify_new_reservations"] = notify_new_reservations
    if notify_active_sales is not None:
        updates["notify_active_sales"] = notify_active_sales

    with transaction.atomic():
        if updates:
            updates["updated_at"] = timezone.now()
            PushSubscription.objects.filter(user=user).update(**updates)

    return selectors.get_user_push_preferences(user)


def delete_push_subscription(user: User, *, endpoint: str) -> int:
    """Elimina la suscripción del usuario para el endpoint dado (idempotente)."""
    cleaned = (endpoint or "").strip()
    if not cleaned:
        raise _validation_error("endpoint", "Indica el endpoint de la suscripción.")
    with transaction.atomic():
        deleted, _ = PushSubscription.objects.filter(user=user, endpoint=cleaned).delete()
    return deleted


def delete_all_user_push_subscriptions(user: User) -> int:
    """Elimina todas las suscripciones push del usuario (ej. al anonimizar cuenta)."""
    deleted, _ = PushSubscription.objects.filter(user=user).delete()
    return deleted


# --- Envío Web Push no bloqueante ------------------------------------------------------------


def _deliver_push_batch(targets: list[PushTarget], payload: dict[str, Any]) -> int:
    """Envía el payload a cada objetivo con timeout corto y depura 404/410 expirados."""
    if not push_is_configured() or not targets:
        return 0

    data = json.dumps(payload, ensure_ascii=False)
    vapid_private_key = settings.VAPID_PRIVATE_KEY.strip()
    vapid_claims = {"sub": settings.VAPID_CLAIMS_SUBJECT}
    expired_ids: list[uuid.UUID] = []
    sent_count = 0

    for target in targets:
        try:
            webpush(
                subscription_info={
                    "endpoint": target.endpoint,
                    "keys": {"p256dh": target.p256dh, "auth": target.auth},
                },
                data=data,
                vapid_private_key=vapid_private_key,
                vapid_claims=vapid_claims,
                timeout=PUSH_REQUEST_TIMEOUT_SECONDS,
            )
            sent_count += 1
        except WebPushException as exc:
            response = getattr(exc, "response", None)
            status_code = getattr(response, "status_code", None)
            if status_code in _EXPIRED_STATUS_CODES:
                expired_ids.append(target.id)
                logger.info(
                    "Suscripción Web Push expirada; programando eliminación",
                    extra={"subscription_id": str(target.id), "status_code": status_code},
                )
            else:
                logger.warning(
                    "Fallo al enviar notificación Web Push",
                    extra={"subscription_id": str(target.id), "status_code": status_code},
                )
        except Exception:
            logger.warning(
                "Error inesperado al enviar notificación Web Push",
                extra={"subscription_id": str(target.id)},
                exc_info=True,
            )

    if expired_ids:
        try:
            PushSubscription.objects.filter(pk__in=expired_ids).delete()
        except Exception:
            logger.warning("No se pudieron limpiar suscripciones Web Push expiradas", exc_info=True)

    return sent_count


def _deliver_push_batch_in_thread(targets: list[PushTarget], payload: dict[str, Any]) -> None:
    close_old_connections()
    try:
        _deliver_push_batch(targets, payload)
    finally:
        close_old_connections()


def send_push_to_subscriptions(
    subscriptions: Iterable[PushSubscription],
    *,
    title: str,
    body: str,
    url: str,
    tag: str,
) -> None:
    """Despacha una notificación Web Push sin bloquear la petición HTTP principal."""
    if not push_is_configured():
        return

    targets = [
        PushTarget(id=sub.id, endpoint=sub.endpoint, p256dh=sub.p256dh, auth=sub.auth)
        for sub in subscriptions
    ]
    if not targets:
        return

    payload = {
        "title": title,
        "body": body,
        "url": url,
        "tag": tag,
    }

    if getattr(settings, "PUSH_SEND_SYNC", False):
        _deliver_push_batch(targets, payload)
        return

    worker = threading.Thread(
        target=_deliver_push_batch_in_thread,
        args=(targets, payload),
        daemon=True,
        name="utrade-webpush",
    )
    worker.start()


# --- Triggers de dominio ---------------------------------------------------------------------


def schedule_new_reservation_push(
    *,
    seller_user_id: uuid.UUID,
    sale_id: uuid.UUID,
    sale_title: str,
    reservation_id: uuid.UUID,
    public_code: str,
    total_units: int,
    total_amount: Decimal,
) -> None:
    """Registra el push de nueva reserva para ejecutarse únicamente tras el commit (Regla 3)."""
    if not push_is_configured():
        return
    transaction.on_commit(
        functools.partial(
            notify_new_reservation_push,
            seller_user_id=seller_user_id,
            sale_id=sale_id,
            sale_title=sale_title,
            reservation_id=reservation_id,
            public_code=public_code,
            total_units=total_units,
            total_amount=total_amount,
        )
    )


def notify_new_reservation_push(
    *,
    seller_user_id: uuid.UUID,
    sale_id: uuid.UUID,
    sale_title: str,
    reservation_id: uuid.UUID,
    public_code: str,
    total_units: int,
    total_amount: Decimal,
) -> None:
    """Notifica al vendedor que recibió una nueva reserva CONFIRMED."""
    if not push_is_configured():
        return

    subscriptions = list(
        PushSubscription.objects.filter(
            user_id=seller_user_id,
            user__is_active=True,
            notify_new_reservations=True,
        )
    )
    if not subscriptions:
        return

    units_label = "1 producto" if total_units == 1 else f"{total_units} productos"
    body = f"{units_label} · ${total_amount:.2f} · Código {public_code}"
    send_push_to_subscriptions(
        subscriptions,
        title=f"Nueva reserva · {sale_title}",
        body=body,
        url=f"/seller/sales/{sale_id}?tab=reservations",
        tag=f"reservation-{reservation_id}",
    )


def schedule_sale_active_push(sale_id: uuid.UUID) -> None:
    """Registra la notificación de venta activa para ejecutarse tras el commit (Regla 3)."""
    if not push_is_configured():
        return
    transaction.on_commit(functools.partial(notify_sale_active_push, sale_id))


def notify_sale_active_push(sale_id: uuid.UUID, *, now: datetime | None = None) -> bool:
    """Notifica una única vez a los compradores cuando una venta está ACTIVE en el campus."""
    if not push_is_configured():
        return False

    current_time = now or timezone.now()
    sale = (
        ScheduledSale.objects.select_related("seller")
        .filter(
            pk=sale_id,
            status=SaleStatus.PUBLISHED,
            seller__is_active=True,
            seller__user__is_active=True,
        )
        .first()
    )
    if sale is None or sale_phase(sale, current_time) != SalePhase.ACTIVE:
        return False
    if not SaleItem.objects.filter(sale=sale, is_active=True).exists():
        return False

    updated = ScheduledSale.objects.filter(
        pk=sale.pk,
        active_push_sent_at__isnull=True,
    ).update(active_push_sent_at=current_time)
    if updated != 1:
        return False

    subscriptions = list(
        PushSubscription.objects.filter(
            notify_active_sales=True,
            user__is_active=True,
        ).exclude(user_id=sale.seller.user_id)
    )
    if not subscriptions:
        return True

    location = (sale.location_text or "").strip()
    body = f"{sale.title} · {sale.seller.venture_name}"
    if location:
        body = f"{body} · {location}"

    send_push_to_subscriptions(
        subscriptions,
        title="Venta activa en el campus",
        body=body,
        url=f"/sales/{sale.id}",
        tag=f"sale-active-{sale.id}",
    )
    return True


def notify_newly_active_sales(*, now: datetime | None = None) -> int:
    """Detecta ventas PUBLISHED que entraron en fase ACTIVE sin push enviado y las notifica."""
    if not push_is_configured():
        return 0

    current_time = now or timezone.now()
    sale_ids = list(
        ScheduledSale.objects.filter(
            status=SaleStatus.PUBLISHED,
            starts_at__lte=current_time,
            ends_at__gt=current_time,
            active_push_sent_at__isnull=True,
            seller__is_active=True,
            seller__user__is_active=True,
        ).values_list("id", flat=True)
    )
    notified = 0
    for sale_id in sale_ids:
        try:
            if notify_sale_active_push(sale_id, now=current_time):
                notified += 1
        except Exception:
            logger.warning(
                "No se pudo procesar notificación push de venta activa",
                extra={"sale_id": str(sale_id)},
                exc_info=True,
            )
    return notified
