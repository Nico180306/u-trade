"""Consultas de solo lectura para notificaciones Web Push (Regla 2: GET 100% puros)."""

from django.conf import settings

from apps.accounts.models import User
from apps.notifications.models import PushSubscription


def push_is_configured() -> bool:
    """True si ambas llaves VAPID están configuradas en el entorno."""
    return bool(
        getattr(settings, "VAPID_PUBLIC_KEY", "").strip()
        and getattr(settings, "VAPID_PRIVATE_KEY", "").strip()
    )


def get_push_config() -> dict[str, object]:
    """Configuración pública para el cliente; nunca expone la llave privada."""
    if not push_is_configured():
        return {"enabled": False, "public_key": ""}
    return {"enabled": True, "public_key": settings.VAPID_PUBLIC_KEY.strip()}


def get_user_push_preferences(user: User) -> dict[str, object]:
    """Preferencias efectivas y número de suscripciones activas del usuario."""
    queryset = PushSubscription.objects.filter(user=user)
    active_count = queryset.count()
    latest = queryset.order_by("-updated_at", "-created_at").first()
    return {
        "notify_new_reservations": latest.notify_new_reservations if latest is not None else True,
        "notify_active_sales": latest.notify_active_sales if latest is not None else True,
        "active_subscriptions_count": active_count,
    }
