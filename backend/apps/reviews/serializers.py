"""Formato de entrada y salida de la API de reseñas. Sin reglas de negocio (viven en services).

Privacidad (LOPDP): campos siempre explícitos. Del comprador solo se publica el primer nombre y
la insignia "Comprador UISEK verificado" (buyer.uisek_email_verified_at IS NOT NULL): nunca
email, teléfono, apellidos ni ids de usuario. Los datos de moderación (hidden_*, hide_reason)
jamás salen por la API.
"""

from rest_framework import serializers

from apps.reviews import selectors
from apps.reviews.models import COMMENT_MAX_LENGTH, RATING_MAX, RATING_MIN, Review

# --- Entrada ---------------------------------------------------------------------------------


class ReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=RATING_MIN, max_value=RATING_MAX)
    comment = serializers.CharField(
        max_length=COMMENT_MAX_LENGTH, required=False, allow_blank=True, default=""
    )


# --- Salida ----------------------------------------------------------------------------------


class ReviewCreatedSerializer(serializers.ModelSerializer):
    reservation_id = serializers.UUIDField(read_only=True)
    seller_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = Review
        fields = ["id", "reservation_id", "seller_id", "rating", "comment", "created_at"]
        read_only_fields = fields


class PublicReviewSerializer(serializers.ModelSerializer):
    buyer_display_name = serializers.SerializerMethodField()
    is_uisek_verified_buyer = serializers.SerializerMethodField()
    is_own = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = [
            "id",
            "rating",
            "comment",
            "created_at",
            "buyer_display_name",
            "is_uisek_verified_buyer",
            "is_own",
        ]
        read_only_fields = fields

    def get_buyer_display_name(self, review: Review) -> str:
        return selectors.buyer_display_name(review.buyer)

    def get_is_uisek_verified_buyer(self, review: Review) -> bool:
        return review.buyer.uisek_email_verified_at is not None

    def get_is_own(self, review: Review) -> bool:
        """True solo si la reseña pertenece al usuario autenticado actual (sin exponer IDs)."""
        request = self.context.get("request")
        user = getattr(request, "user", None)
        return bool(user and user.is_authenticated and review.buyer_id == user.pk)
