"""Validación de formato y serialización de reservas. Sin reglas de negocio (viven en services)
ni cálculos de dominio: los campos derivados delegan en las funciones puras de selectors.

Todos los serializers declaran sus campos explícitamente (nunca "__all__"): `qr_nonce` y los
datos de contacto del comprador jamás salen por la API.
"""

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.reservations import selectors
from apps.reservations.models import Reservation, ReservationItem
from apps.sales.models import ScheduledSale
from apps.sales.selectors import sale_phase
from apps.sellers.models import SellerProfile

MAX_ITEMS_PER_RESERVATION = 50

# Literales de apps.reviews.selectors.ReviewIneligibilityReason (fuente de verdad). Se declaran
# aquí para no importar apps.reviews a nivel de módulo (reviews depende de reservations);
# apps/reviews/tests/test_reservation_eligibility.py verifica que coincidan.
REVIEW_INELIGIBILITY_REASONS = ("NOT_DELIVERED", "ALREADY_REVIEWED", "SELLER_COOLDOWN_30D")


def _now(serializer):
    return serializer.context["now"]


# --- Entrada ---------------------------------------------------------------------------------


class ReservationItemInputSerializer(serializers.Serializer):
    sale_item_id = serializers.UUIDField()
    quantity = serializers.IntegerField(min_value=1)


class ReservationCreateSerializer(serializers.Serializer):
    sale_id = serializers.UUIDField()
    client_request_id = serializers.UUIDField(
        help_text="UUID generado por el cliente para cada intento de reserva (idempotencia)."
    )
    items = ReservationItemInputSerializer(
        many=True, allow_empty=False, max_length=MAX_ITEMS_PER_RESERVATION
    )


class ReservationReleaseSerializer(serializers.Serializer):
    """`reason` vacío o ausente llega al servicio, que responde RELEASE_REASON_REQUIRED."""

    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


# --- Salida: piezas comunes ------------------------------------------------------------------


class ReservationLineSerializer(serializers.ModelSerializer):
    sale_item_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = ReservationItem
        fields = ["id", "sale_item_id", "item_name_snapshot", "unit_price_snapshot", "quantity"]
        read_only_fields = fields


class ReservationSaleSerializer(serializers.ModelSerializer):
    phase = serializers.SerializerMethodField()

    class Meta:
        model = ScheduledSale
        fields = [
            "id",
            "title",
            "location_text",
            "starts_at",
            "ends_at",
            "status",
            "phase",
            "accepted_payment_methods",
        ]
        read_only_fields = fields

    def get_phase(self, sale: ScheduledSale) -> str | None:
        return sale_phase(sale, _now(self))


class ReservationSellerSerializer(serializers.ModelSerializer):
    """`contact_phone` solo mientras la reserva está CONFIRMED (LOPDP); en otro caso null."""

    contact_phone = serializers.SerializerMethodField()

    class Meta:
        model = SellerProfile
        fields = ["id", "venture_name", "contact_phone"]
        read_only_fields = fields

    def get_contact_phone(self, seller: SellerProfile) -> str | None:
        return seller.contact_phone if self.context.get("show_contact") else None


# --- Salida: comprador -----------------------------------------------------------------------


class ReservationSerializer(serializers.ModelSerializer):
    sale = serializers.SerializerMethodField()
    seller = serializers.SerializerMethodField()
    items = ReservationLineSerializer(many=True, read_only=True)
    can_cancel = serializers.SerializerMethodField()
    cancel_deadline_at = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()
    review_ineligibility_reason = serializers.SerializerMethodField()

    class Meta:
        model = Reservation
        fields = [
            "id",
            "public_code",
            "status",
            "total_amount_snapshot",
            "sale",
            "seller",
            "items",
            "can_cancel",
            "cancel_deadline_at",
            "can_review",
            "review_ineligibility_reason",
            "cancelled_at",
            "cancellation_reason",
            "delivered_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    @extend_schema_field(ReservationSaleSerializer)
    def get_sale(self, reservation: Reservation) -> dict:
        return ReservationSaleSerializer(reservation.sale, context=self.context).data

    @extend_schema_field(ReservationSellerSerializer)
    def get_seller(self, reservation: Reservation) -> dict:
        context = {**self.context, "show_contact": selectors.seller_contact_visible(reservation)}
        return ReservationSellerSerializer(reservation.sale.seller, context=context).data

    def get_can_cancel(self, reservation: Reservation) -> bool:
        return selectors.can_cancel(reservation, _now(self))

    @extend_schema_field(serializers.DateTimeField())
    def get_cancel_deadline_at(self, reservation: Reservation):
        return serializers.DateTimeField().to_representation(
            selectors.cancel_deadline_at(reservation.sale)
        )

    def get_can_review(self, reservation: Reservation) -> bool:
        return selectors.can_review(reservation, _now(self))

    @extend_schema_field(
        serializers.ChoiceField(choices=REVIEW_INELIGIBILITY_REASONS, allow_null=True)
    )
    def get_review_ineligibility_reason(self, reservation: Reservation) -> str | None:
        return selectors.review_ineligibility_reason(reservation, _now(self))


class ReservationDetailSerializer(ReservationSerializer):
    server_time = serializers.SerializerMethodField()

    class Meta(ReservationSerializer.Meta):
        fields = [*ReservationSerializer.Meta.fields, "server_time"]
        read_only_fields = fields

    @extend_schema_field(serializers.DateTimeField())
    def get_server_time(self, reservation: Reservation):
        return serializers.DateTimeField().to_representation(_now(self))


class ReservationListResponseSerializer(serializers.Serializer):
    server_time = serializers.DateTimeField()
    results = ReservationSerializer(many=True)


# --- Salida: vendedor ------------------------------------------------------------------------


class ReservationBuyerSerializer(serializers.Serializer):
    """Datos mínimos del comprador para entregar el pedido: solo el nombre (LOPDP)."""

    full_name = serializers.CharField(read_only=True)


class SellerReservationSerializer(serializers.ModelSerializer):
    buyer = ReservationBuyerSerializer(read_only=True)
    items = ReservationLineSerializer(many=True, read_only=True)
    can_release = serializers.SerializerMethodField()
    release_available_at = serializers.SerializerMethodField()

    class Meta:
        model = Reservation
        fields = [
            "id",
            "public_code",
            "status",
            "total_amount_snapshot",
            "buyer",
            "items",
            "can_release",
            "release_available_at",
            "cancelled_at",
            "cancellation_reason",
            "delivered_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_can_release(self, reservation: Reservation) -> bool:
        return selectors.can_release(reservation, _now(self))

    @extend_schema_field(serializers.DateTimeField())
    def get_release_available_at(self, reservation: Reservation):
        return serializers.DateTimeField().to_representation(
            selectors.release_available_at(reservation)
        )


class SellerReservationDetailSerializer(SellerReservationSerializer):
    server_time = serializers.SerializerMethodField()

    class Meta(SellerReservationSerializer.Meta):
        fields = [*SellerReservationSerializer.Meta.fields, "server_time"]
        read_only_fields = fields

    @extend_schema_field(serializers.DateTimeField())
    def get_server_time(self, reservation: Reservation):
        return serializers.DateTimeField().to_representation(_now(self))


class SellerReservationListResponseSerializer(serializers.Serializer):
    server_time = serializers.DateTimeField()
    results = SellerReservationSerializer(many=True)
