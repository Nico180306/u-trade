"""Reportes de moderación (blueprint v1.2 §3: "Gestión exclusiva desde Django Admin").

Toda creación y resolución vive en reports.services. El objetivo es polimórfico
(`target_type` + `target_id` UUID, sin FK) tal como lo define el blueprint; el servicio valida
que exista y sea visible públicamente al crear el reporte.

CHECK de coherencia (patrón de penalties.models):
- OPEN no tiene resolución (`resolved_at` NULL y `resolution_note` vacía).
- RESOLVED / DISMISSED tienen `resolved_at` y `resolution_note` no vacía.
- `resolved_by` es SET_NULL y queda fuera del CHECK.

UNIQUE parcial (reporter, target_type, target_id) WHERE status = 'OPEN': un usuario no puede
acumular reportes abiertos duplicados sobre el mismo objetivo; una vez resuelto puede volver a
reportarlo.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import BaseModel

REASON_MAX_LENGTH = 500
RESOLUTION_NOTE_MAX_LENGTH = 500

_NON_BLANK = r"\S"


class ReportTargetType(models.TextChoices):
    SELLER = "SELLER", "Emprendimiento"
    REVIEW = "REVIEW", "Reseña"
    SALE = "SALE", "Venta"


class ReportCategory(models.TextChoices):
    FRAUD = "FRAUD", "Fraude o estafa"
    INAPPROPRIATE_CONTENT = "INAPPROPRIATE_CONTENT", "Contenido inapropiado"
    PROHIBITED_ITEM = "PROHIBITED_ITEM", "Producto prohibido"
    HARASSMENT = "HARASSMENT", "Acoso o trato indebido"
    SPAM = "SPAM", "Spam"
    OTHER = "OTHER", "Otro"


class ReportStatus(models.TextChoices):
    OPEN = "OPEN", "Abierto"
    RESOLVED = "RESOLVED", "Resuelto"
    DISMISSED = "DISMISSED", "Descartado"


class Report(BaseModel):
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reports_filed"
    )
    target_type = models.CharField(max_length=16, choices=ReportTargetType.choices)
    target_id = models.UUIDField()
    category = models.CharField(max_length=32, choices=ReportCategory.choices)
    reason = models.CharField(max_length=REASON_MAX_LENGTH)
    status = models.CharField(
        max_length=16, choices=ReportStatus.choices, default=ReportStatus.OPEN
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_reports",
    )
    resolution_note = models.CharField(
        max_length=RESOLUTION_NOTE_MAX_LENGTH, blank=True, default=""
    )

    class Meta:
        verbose_name = "reporte"
        verbose_name_plural = "reportes"
        constraints = [
            models.CheckConstraint(
                condition=Q(target_type__in=ReportTargetType.values),
                name="report_target_type_valid",
            ),
            models.CheckConstraint(
                condition=Q(category__in=ReportCategory.values), name="report_category_valid"
            ),
            models.CheckConstraint(
                condition=Q(status__in=ReportStatus.values), name="report_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(reason__regex=_NON_BLANK), name="report_reason_not_blank"
            ),
            models.CheckConstraint(
                condition=(
                    ~Q(status=ReportStatus.OPEN) | Q(resolved_at__isnull=True, resolution_note="")
                ),
                name="report_open_unresolved",
            ),
            models.CheckConstraint(
                condition=(
                    Q(status=ReportStatus.OPEN)
                    | Q(resolved_at__isnull=False, resolution_note__regex=_NON_BLANK)
                ),
                name="report_closed_complete",
            ),
            models.UniqueConstraint(
                fields=["reporter", "target_type", "target_id"],
                condition=Q(status=ReportStatus.OPEN),
                name="unique_open_report_per_reporter_target",
            ),
        ]
        indexes = [
            models.Index(fields=["status", "-created_at"], name="idx_report_status_crt"),
            models.Index(fields=["target_type", "target_id"], name="idx_report_target"),
        ]

    def __str__(self) -> str:
        return f"Reporte {self.get_target_type_display()} ({self.get_status_display()})"
