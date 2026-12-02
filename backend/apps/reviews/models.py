"""Reseñas verificadas (blueprint v1.2 §3 y §6).

Toda creación y moderación vive en reviews.services. Los CHECK hacen que la base de datos rechace
estados que ninguna transición legítima produce:

- `rating` entre 1 y 5.
- Moderación: `hidden_at` y `hide_reason` (no vacío) se fijan juntos al ocultar y se limpian
  juntos al restaurar. `hidden_by` es SET_NULL y por eso queda fuera del CHECK: borrar al admin
  dejaría la fila incoherente y el DELETE fallaría.

UNIQUE(reservation_id) lo garantiza el OneToOne: 1 reseña por reserva a nivel de base de datos.
El cooldown de REVIEW_SELLER_COOLDOWN_DAYS por par (buyer, seller) es una regla temporal que
aplica el servicio bajo lock del comprador (no es expresable como constraint).
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import BaseModel

COMMENT_MAX_LENGTH = 500
HIDE_REASON_MAX_LENGTH = 500
RATING_MIN = 1
RATING_MAX = 5

# "No vacío" = al menos un carácter que no sea espacio en blanco.
_NON_BLANK = r"\S"


class Review(BaseModel):
    """Reseña de un comprador sobre el vendedor de una reserva DELIVERED.

    `seller` y `buyer` se desnormalizan desde la reserva para servir sin JOIN el listado público
    (seller, hidden_at, -created_at) y la consulta del cooldown (buyer, seller, -created_at).
    """

    reservation = models.OneToOneField(
        "reservations.Reservation", on_delete=models.PROTECT, related_name="review"
    )
    seller = models.ForeignKey(
        "sellers.SellerProfile", on_delete=models.PROTECT, related_name="reviews"
    )
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reviews"
    )
    rating = models.PositiveSmallIntegerField()
    comment = models.CharField(max_length=COMMENT_MAX_LENGTH, blank=True, default="")
    hidden_at = models.DateTimeField(null=True, blank=True)
    hidden_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="hidden_reviews",
    )
    hide_reason = models.CharField(max_length=HIDE_REASON_MAX_LENGTH, blank=True, default="")

    class Meta:
        verbose_name = "reseña"
        verbose_name_plural = "reseñas"
        constraints = [
            models.CheckConstraint(
                condition=Q(rating__gte=RATING_MIN, rating__lte=RATING_MAX),
                name="review_rating_between_1_and_5",
            ),
            models.CheckConstraint(
                condition=(
                    Q(hidden_at__isnull=True, hide_reason="")
                    | Q(hidden_at__isnull=False, hide_reason__regex=_NON_BLANK)
                ),
                name="review_hidden_fields_coherent",
            ),
        ]
        indexes = [
            models.Index(
                fields=["seller", "hidden_at", "-created_at"], name="idx_review_seller_hid_crt"
            ),
            models.Index(
                fields=["buyer", "seller", "-created_at"], name="idx_review_buyer_sel_crt"
            ),
        ]

    @property
    def is_hidden(self) -> bool:
        return self.hidden_at is not None

    def __str__(self) -> str:
        return f"Reseña {self.rating}/5 ({self.created_at:%Y-%m-%d})"
