"""Modelos de notificaciones Web Push."""

from django.conf import settings
from django.db import models

from apps.core.models import BaseModel


class PushSubscription(BaseModel):
    """Suscripción Web Push (VAPID) de un navegador/dispositivo asociado a un usuario."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_subscriptions",
    )
    endpoint = models.URLField(max_length=500, unique=True)
    p256dh = models.CharField(max_length=255)
    auth = models.CharField(max_length=255)
    user_agent = models.CharField(max_length=255, blank=True, default="")
    notify_new_reservations = models.BooleanField(default=True)
    notify_active_sales = models.BooleanField(default=True)

    class Meta:
        verbose_name = "suscripción push"
        verbose_name_plural = "suscripciones push"
        indexes = [
            models.Index(fields=["user"], name="idx_push_sub_user"),
            models.Index(fields=["notify_active_sales"], name="idx_push_sub_active_sales"),
        ]

    def __str__(self) -> str:
        return f"PushSubscription({self.user_id}, {self.id})"
