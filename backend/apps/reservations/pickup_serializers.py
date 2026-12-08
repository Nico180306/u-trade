"""Serializers de QR y validación presencial de entrega.

Campos siempre explícitos: `qr_nonce` jamás se expone por API.
"""

from rest_framework import serializers


class ReservationQRResponseSerializer(serializers.Serializer):
    """Payload QR firmado para el comprador dueño de una reserva CONFIRMED."""

    reservation_id = serializers.UUIDField(read_only=True)
    public_code = serializers.CharField(read_only=True)
    qr_payload = serializers.CharField(read_only=True)
    server_time = serializers.DateTimeField(read_only=True)


class PickupValidationSerializer(serializers.Serializer):
    """Entrada para validar entrega por QR (`qr_payload`) o código manual."""

    qr_payload = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default=None,
        max_length=256,
        help_text="Cadena firmada `UTRADE:v1:<reservation_uuid>:<hmac_sha256_b64url>`.",
    )
    sale_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        default=None,
        help_text="UUID de la venta propia (obligatorio junto a `public_code` en modo manual).",
    )
    public_code = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default=None,
        max_length=32,
        help_text="Código público de respaldo de la reserva (ej. `UT-7K9P2M`).",
    )
