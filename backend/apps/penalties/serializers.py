"""Formato de entrada y salida de la API de penalizaciones. Sin reglas de negocio: los campos
derivados delegan en las funciones puras de penalties.selectors.

Privacidad (LOPDP): campos siempre explícitos. De la venta y del vendedor solo lo mínimo
(título, fechas, emprendimiento, public_code): nunca contact_phone, emails, qr_nonce ni la
identidad del admin que anuló, levantó o resolvió (voided_by, lifted_by, resolved_by).
"""

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.penalties import selectors
from apps.penalties.models import (
    DISPUTE_REASON_MAX_LENGTH,
    NoShowDispute,
    UserPenaltyStrike,
    UserSuspension,
)
from apps.reservations.models import Reservation


def _now(serializer):
    return serializer.context["now"]


# --- Entrada ---------------------------------------------------------------------------------


class DisputeCreateSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=DISPUTE_REASON_MAX_LENGTH)


# --- Salida ----------------------------------------------------------------------------------


class PenaltySaleSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField()
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    venture_name = serializers.CharField(source="seller.venture_name")


class PenaltyReservationSerializer(serializers.ModelSerializer):
    sale = PenaltySaleSerializer()

    class Meta:
        model = Reservation
        fields = ["id", "public_code", "sale"]
        read_only_fields = fields


class DisputeSerializer(serializers.ModelSerializer):
    strike_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = NoShowDispute
        fields = [
            "id",
            "strike_id",
            "status",
            "reason",
            "created_at",
            "resolved_at",
            "resolution_note",
        ]
        read_only_fields = fields


class DisputeCreatedSerializer(DisputeSerializer):
    server_time = serializers.SerializerMethodField()

    class Meta(DisputeSerializer.Meta):
        fields = [*DisputeSerializer.Meta.fields, "server_time"]
        read_only_fields = fields

    @extend_schema_field(serializers.DateTimeField())
    def get_server_time(self, dispute: NoShowDispute):
        return serializers.DateTimeField().to_representation(_now(self))


class StrikeSerializer(serializers.ModelSerializer):
    reservation = PenaltyReservationSerializer()
    suspension_id = serializers.UUIDField(read_only=True, allow_null=True)
    is_valid = serializers.SerializerMethodField()
    dispute_deadline_at = serializers.SerializerMethodField()
    can_dispute = serializers.SerializerMethodField()
    dispute = serializers.SerializerMethodField()

    class Meta:
        model = UserPenaltyStrike
        fields = [
            "id",
            "reason",
            "created_at",
            "is_valid",
            "consumed_at",
            "suspension_id",
            "voided_at",
            "void_reason",
            "dispute_deadline_at",
            "can_dispute",
            "dispute",
            "reservation",
        ]
        read_only_fields = fields

    def get_is_valid(self, strike: UserPenaltyStrike) -> bool:
        return selectors.is_strike_valid(strike, _now(self))

    @extend_schema_field(serializers.DateTimeField())
    def get_dispute_deadline_at(self, strike: UserPenaltyStrike):
        return serializers.DateTimeField().to_representation(selectors.dispute_deadline_at(strike))

    def get_can_dispute(self, strike: UserPenaltyStrike) -> bool:
        return selectors.can_dispute(strike, _now(self))

    @extend_schema_field(DisputeSerializer(allow_null=True))
    def get_dispute(self, strike: UserPenaltyStrike):
        return DisputeSerializer(strike.dispute).data if selectors.has_dispute(strike) else None


class SuspensionSerializer(serializers.ModelSerializer):
    is_active = serializers.SerializerMethodField()

    class Meta:
        model = UserSuspension
        fields = [
            "id",
            "starts_at",
            "ends_at",
            "created_by",
            "is_active",
            "lifted_at",
            "lift_reason",
        ]
        read_only_fields = fields

    def get_is_active(self, suspension: UserSuspension) -> bool:
        return selectors.is_suspension_active(suspension, _now(self))


class PendingNoShowSerializer(serializers.ModelSerializer):
    """Ausencia proyectada: reserva CONFIRMED en venta CLOSED que aún no se materializó."""

    reservation_id = serializers.UUIDField(source="id")
    sale = PenaltySaleSerializer()

    class Meta:
        model = Reservation
        fields = ["reservation_id", "public_code", "sale"]
        read_only_fields = fields


class PenaltiesOverviewSerializer(serializers.Serializer):
    server_time = serializers.DateTimeField()
    strike_threshold = serializers.IntegerField()
    strike_window_days = serializers.IntegerField()
    suspension_days = serializers.IntegerField()
    dispute_window_hours = serializers.IntegerField()
    valid_strikes_count = serializers.IntegerField()
    strikes_toward_suspension = serializers.IntegerField()
    active_suspension = SuspensionSerializer(allow_null=True)
    strikes = StrikeSerializer(many=True)
    suspensions = SuspensionSerializer(many=True)
    pending_no_shows = PendingNoShowSerializer(many=True)
    projected_strikes_toward_suspension = serializers.IntegerField()
    projected_new_suspension = serializers.BooleanField()
