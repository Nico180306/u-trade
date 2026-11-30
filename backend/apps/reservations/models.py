"""Modelos de reservas (blueprint v1.2 §3 y §5).

Toda transición de estado vive en reservations.services. `qr_nonce` y `delivered_by` existen
desde ya para no requerir otra migración en feature/qr-validation-be, pero la lógica QR/HMAC
no se implementa aquí y `qr_nonce` jamás se expone por API ni en el Django Admin.
"""

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import BaseModel


class ReservationStatus(models.TextChoices):
    CONFIRMED = "CONFIRMED", "Confirmada"
    DELIVERED = "DELIVERED", "Entregada"
    CANCELLED_BY_BUYER = "CANCELLED_BY_BUYER", "Cancelada por el comprador"
    CANCELLED_BY_SELLER = "CANCELLED_BY_SELLER", "Cancelada por el vendedor"
    NO_SHOW = "NO_SHOW", "No se presentó"


CANCELLED_STATUSES = (ReservationStatus.CANCELLED_BY_BUYER, ReservationStatus.CANCELLED_BY_SELLER)

# Motivos de sistema para `cancellation_reason` (las cancelaciones que no escribe una persona).
SALE_CANCELLED_REASON = "SALE_CANCELLED"
ACCOUNT_DELETED_REASON = "ACCOUNT_DELETED"


class Reservation(BaseModel):
    """Reserva de un comprador sobre una venta programada."""

    sale = models.ForeignKey(
        "sales.ScheduledSale", on_delete=models.PROTECT, related_name="reservations"
    )
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reservations"
    )
    client_request_id = models.UUIDField()
    public_code = models.CharField(max_length=10)
    status = models.CharField(
        max_length=24, choices=ReservationStatus.choices, default=ReservationStatus.CONFIRMED
    )
    total_amount_snapshot = models.DecimalField(max_digits=10, decimal_places=2)
    qr_nonce = models.UUIDField(default=uuid.uuid4, editable=False)
    delivered_at = models.DateTimeField(null=True, blank=True)
    delivered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="delivered_reservations",
    )
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=500, blank=True, default="")

    class Meta:
        verbose_name = "reserva"
        verbose_name_plural = "reservas"
        constraints = [
            models.UniqueConstraint(
                fields=["buyer", "client_request_id"],
                name="unique_reservation_request_per_buyer",
            ),
            models.UniqueConstraint(
                fields=["sale", "public_code"],
                name="unique_reservation_public_code_per_sale",
            ),
            models.CheckConstraint(
                condition=Q(total_amount_snapshot__gt=0), name="reservation_total_positive"
            ),
            # Coherencia de estado (blueprint §5): la base de datos rechaza combinaciones que
            # ninguna transición legítima puede producir.
            models.CheckConstraint(
                condition=Q(status__in=ReservationStatus.values), name="reservation_status_valid"
            ),
            models.CheckConstraint(
                condition=(
                    Q(status__in=CANCELLED_STATUSES, cancelled_at__isnull=False)
                    | (~Q(status__in=CANCELLED_STATUSES) & Q(cancelled_at__isnull=True))
                ),
                name="reservation_cancelled_at_consistent",
            ),
            models.CheckConstraint(
                condition=(
                    Q(status=ReservationStatus.DELIVERED, delivered_at__isnull=False)
                    | (~Q(status=ReservationStatus.DELIVERED) & Q(delivered_at__isnull=True))
                ),
                name="reservation_delivered_at_consistent",
            ),
            models.CheckConstraint(
                # "No vacío" = al menos un carácter que no sea espacio en blanco.
                condition=(
                    ~Q(status=ReservationStatus.CANCELLED_BY_SELLER)
                    | Q(cancellation_reason__regex=r"\S")
                ),
                name="reservation_seller_cancel_has_reason",
            ),
        ]
        indexes = [
            models.Index(
                fields=["buyer", "status", "-created_at"], name="idx_resv_buyer_status_created"
            ),
            models.Index(
                fields=["sale", "status", "-created_at"], name="idx_resv_sale_status_created"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.public_code} ({self.get_status_display()})"


class ReservationItem(BaseModel):
    """Línea de una reserva con snapshot de nombre y precio al momento de reservar."""

    reservation = models.ForeignKey(Reservation, on_delete=models.CASCADE, related_name="items")
    sale_item = models.ForeignKey(
        "sales.SaleItem", on_delete=models.PROTECT, related_name="reservation_items"
    )
    item_name_snapshot = models.CharField(max_length=120)
    unit_price_snapshot = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField()

    class Meta:
        verbose_name = "producto reservado"
        verbose_name_plural = "productos reservados"
        constraints = [
            models.UniqueConstraint(
                fields=["reservation", "sale_item"], name="unique_reservation_item_per_sale_item"
            ),
            models.CheckConstraint(
                condition=Q(quantity__gte=1), name="reservation_item_quantity_at_least_one"
            ),
            models.CheckConstraint(
                condition=Q(unit_price_snapshot__gt=0),
                name="reservation_item_unit_price_positive",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x {self.item_name_snapshot}"
