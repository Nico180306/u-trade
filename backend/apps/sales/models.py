"""Modelos de ventas programadas.

Solo se persisten los estados DRAFT, PUBLISHED y CANCELLED. Las fases temporales
(UPCOMING, ACTIVE, RECONCILING, CLOSED) se derivan siempre con `selectors.sale_phase(sale, now)`
y jamás se guardan en base de datos.
"""

from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models import F, Q

from apps.core.models import BaseModel


class PaymentMethod(models.TextChoices):
    CASH = "CASH", "Efectivo"
    TRANSFER = "TRANSFER", "Transferencia"
    DEUNA = "DEUNA", "DeUna"
    PEIGO = "PEIGO", "Peigo"


class SaleStatus(models.TextChoices):
    """Únicos estados persistidos de una venta."""

    DRAFT = "DRAFT", "Borrador"
    PUBLISHED = "PUBLISHED", "Publicada"
    CANCELLED = "CANCELLED", "Cancelada"


class SalePhase(models.TextChoices):
    """Fase derivada del tiempo. Enum de dominio: NO es un campo de base de datos."""

    UPCOMING = "UPCOMING", "Próxima"
    ACTIVE = "ACTIVE", "Activa"
    RECONCILING = "RECONCILING", "En conciliación"
    CLOSED = "CLOSED", "Cerrada"


class ScheduledSale(BaseModel):
    """Venta programada de un emprendimiento. Sus mutaciones viven en sales.services."""

    seller = models.ForeignKey(
        "sellers.SellerProfile", on_delete=models.PROTECT, related_name="sales"
    )
    cloned_from = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True, related_name="clones"
    )
    title = models.CharField(max_length=140)
    description = models.TextField(max_length=2000, blank=True, default="")
    location_text = models.CharField(max_length=255)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    accepted_payment_methods = ArrayField(
        models.CharField(max_length=20, choices=PaymentMethod.choices)
    )
    status = models.CharField(max_length=20, choices=SaleStatus.choices, default=SaleStatus.DRAFT)
    active_push_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "venta programada"
        verbose_name_plural = "ventas programadas"
        constraints = [
            models.CheckConstraint(
                condition=Q(ends_at__gt=F("starts_at")), name="sale_ends_after_starts"
            ),
        ]
        indexes = [
            models.Index(
                fields=["status", "starts_at", "ends_at"], name="idx_sale_status_schedule"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.get_status_display()})"


class SaleItem(BaseModel):
    """Producto de una venta. El stock solo cambia por deltas atómicos en sales.services."""

    sale = models.ForeignKey(ScheduledSale, on_delete=models.CASCADE, related_name="items")
    name = models.CharField(max_length=120)
    description = models.TextField(max_length=1000, blank=True, default="")
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    image_url = models.URLField(max_length=500, blank=True, default="")
    image_public_id = models.CharField(max_length=255, blank=True, default="")
    initial_stock = models.PositiveIntegerField()
    available_stock = models.IntegerField()
    max_per_buyer = models.PositiveIntegerField(default=5)
    display_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = "producto de venta"
        verbose_name_plural = "productos de venta"
        constraints = [
            models.CheckConstraint(condition=Q(unit_price__gt=0), name="item_unit_price_positive"),
            models.CheckConstraint(
                condition=Q(initial_stock__gte=1), name="item_initial_stock_at_least_one"
            ),
            models.CheckConstraint(
                condition=Q(available_stock__gte=0), name="item_available_stock_non_negative"
            ),
            models.CheckConstraint(
                condition=Q(available_stock__lte=F("initial_stock")),
                name="item_available_lte_initial",
            ),
            models.CheckConstraint(
                condition=Q(max_per_buyer__gte=1), name="item_max_per_buyer_at_least_one"
            ),
        ]
        indexes = [
            models.Index(fields=["sale", "display_order"], name="idx_item_sale_order"),
        ]

    def __str__(self) -> str:
        return self.name
