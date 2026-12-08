"""Modelos del motor de penalizaciones (blueprint v1.2 §3 y §5).

Toda transición vive en penalties.services. Los CHECK de coherencia hacen que la base de datos
rechace combinaciones que ninguna transición legítima produce:

- Strike: `voided_at` y `void_reason` se fijan juntos (anular); `consumed_at` y `suspension` se
  fijan o se limpian juntos (consumir / restaurar el strike hermano en void_strike). Un strike
  anulado puede seguir consumido (su suspensión ya terminó y no se levanta): no hay CHECK entre
  ambos grupos.
- Suspensión: `lifted_at` y `lift_reason` se fijan juntos (levantar).
- Disputa: OPEN no tiene resolución; APPROVED/REJECTED tienen `resolved_at` y nota.

Los FK al admin que actúa (`voided_by`, `lifted_by`, `resolved_by`) son SET_NULL y por eso no
entran en los CHECK: borrar a ese usuario dejaría la fila incoherente y el DELETE fallaría.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import BaseModel

REASON_MAX_LENGTH = 500
DISPUTE_REASON_MAX_LENGTH = 1000

# "No vacío" = al menos un carácter que no sea espacio en blanco.
_NON_BLANK = r"\S"


class StrikeReason(models.TextChoices):
    NO_SHOW_AUTO = "NO_SHOW_AUTO", "Ausencia automática (NO_SHOW)"


class SuspensionCreatedBy(models.TextChoices):
    SYSTEM = "SYSTEM", "Sistema"
    ADMIN = "ADMIN", "Administrador"


class DisputeStatus(models.TextChoices):
    OPEN = "OPEN", "Abierta"
    APPROVED = "APPROVED", "Aprobada"
    REJECTED = "REJECTED", "Rechazada"


class UserSuspension(BaseModel):
    """Suspensión de reservas. Activa si starts_at <= now < ends_at y lifted_at IS NULL."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="suspensions"
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    created_by = models.CharField(
        max_length=8, choices=SuspensionCreatedBy.choices, default=SuspensionCreatedBy.SYSTEM
    )
    lifted_at = models.DateTimeField(null=True, blank=True)
    lifted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="lifted_suspensions",
    )
    lift_reason = models.CharField(max_length=REASON_MAX_LENGTH, blank=True, default="")

    class Meta:
        verbose_name = "suspensión"
        verbose_name_plural = "suspensiones"
        constraints = [
            models.CheckConstraint(
                condition=Q(ends_at__gt=models.F("starts_at")),
                name="suspension_ends_after_starts",
            ),
            models.CheckConstraint(
                condition=Q(created_by__in=SuspensionCreatedBy.values),
                name="suspension_created_by_valid",
            ),
            models.CheckConstraint(
                condition=(
                    Q(lifted_at__isnull=True, lift_reason="")
                    | Q(lifted_at__isnull=False, lift_reason__regex=_NON_BLANK)
                ),
                name="suspension_lift_fields_coherent",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "ends_at", "lifted_at"], name="idx_susp_user_ends_lifted"),
        ]

    def __str__(self) -> str:
        return f"Suspensión {self.starts_at:%Y-%m-%d} → {self.ends_at:%Y-%m-%d}"


class UserPenaltyStrike(BaseModel):
    """Strike automático por NO_SHOW. Vigente si created_at > now - STRIKE_WINDOW_DAYS."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="penalty_strikes"
    )
    reservation = models.OneToOneField(
        "reservations.Reservation", on_delete=models.PROTECT, related_name="penalty_strike"
    )
    reason = models.CharField(
        max_length=16, choices=StrikeReason.choices, default=StrikeReason.NO_SHOW_AUTO
    )
    consumed_at = models.DateTimeField(null=True, blank=True)
    suspension = models.ForeignKey(
        UserSuspension,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="strikes",
    )
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="voided_strikes",
    )
    void_reason = models.CharField(max_length=REASON_MAX_LENGTH, blank=True, default="")

    class Meta:
        verbose_name = "strike"
        verbose_name_plural = "strikes"
        constraints = [
            models.CheckConstraint(
                condition=Q(reason__in=StrikeReason.values), name="strike_reason_valid"
            ),
            models.CheckConstraint(
                condition=(
                    Q(voided_at__isnull=True, void_reason="")
                    | Q(voided_at__isnull=False, void_reason__regex=_NON_BLANK)
                ),
                name="strike_void_fields_coherent",
            ),
            models.CheckConstraint(
                condition=(
                    Q(consumed_at__isnull=True, suspension__isnull=True)
                    | Q(consumed_at__isnull=False, suspension__isnull=False)
                ),
                name="strike_consumed_fields_coherent",
            ),
        ]
        indexes = [
            models.Index(
                fields=["user", "voided_at", "consumed_at", "created_at"],
                name="idx_strike_user_void_cons_crt",
            ),
        ]

    def __str__(self) -> str:
        return f"Strike {self.get_reason_display()} ({self.created_at:%Y-%m-%d})"


class NoShowDispute(BaseModel):
    """Disputa del comprador sobre un strike (DISPUTE_WINDOW_HOURS desde strike.created_at).

    Comprador y reserva se derivan del strike (`strike.user`, `strike.reservation`): un único FK
    de dominio evita datos duplicados y locks KEY SHARE adicionales al insertar.
    """

    strike = models.OneToOneField(
        UserPenaltyStrike, on_delete=models.PROTECT, related_name="dispute"
    )
    reason = models.TextField(max_length=DISPUTE_REASON_MAX_LENGTH)
    status = models.CharField(
        max_length=16, choices=DisputeStatus.choices, default=DisputeStatus.OPEN
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_disputes",
    )
    resolution_note = models.CharField(max_length=REASON_MAX_LENGTH, blank=True, default="")

    class Meta:
        verbose_name = "disputa de ausencia"
        verbose_name_plural = "disputas de ausencia"
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=DisputeStatus.values), name="dispute_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(reason__regex=_NON_BLANK), name="dispute_reason_not_blank"
            ),
            models.CheckConstraint(
                condition=(
                    ~Q(status=DisputeStatus.OPEN) | Q(resolved_at__isnull=True, resolution_note="")
                ),
                name="dispute_open_unresolved",
            ),
            models.CheckConstraint(
                condition=(
                    Q(status=DisputeStatus.OPEN)
                    | Q(resolved_at__isnull=False, resolution_note__regex=_NON_BLANK)
                ),
                name="dispute_resolved_complete",
            ),
        ]

    def __str__(self) -> str:
        return f"Disputa {self.get_status_display()}"
