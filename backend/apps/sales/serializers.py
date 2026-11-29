"""Validación de formato y serialización de ventas. Sin reglas de negocio (viven en services)."""

from decimal import Decimal

from rest_framework import serializers

from apps.sales.media import UploadPurpose
from apps.sales.models import PaymentMethod, SaleItem, SaleStatus, ScheduledSale
from apps.sales.selectors import sale_phase


class SaleItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SaleItem
        fields = [
            "id",
            "name",
            "description",
            "unit_price",
            "image_url",
            "image_public_id",
            "initial_stock",
            "available_stock",
            "max_per_buyer",
            "display_order",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class SaleSerializer(serializers.ModelSerializer):
    """`phase` se calcula en cada respuesta con sale_phase(); nunca se guarda."""

    phase = serializers.SerializerMethodField()
    cloned_from = serializers.PrimaryKeyRelatedField(read_only=True)
    items = SaleItemSerializer(many=True, read_only=True)

    class Meta:
        model = ScheduledSale
        fields = [
            "id",
            "title",
            "description",
            "location_text",
            "starts_at",
            "ends_at",
            "accepted_payment_methods",
            "status",
            "phase",
            "cloned_from",
            "items",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_phase(self, sale: ScheduledSale) -> str | None:
        return sale_phase(sale)


def _payment_methods_field(**kwargs) -> serializers.ListField:
    return serializers.ListField(
        child=serializers.ChoiceField(choices=PaymentMethod.choices), allow_empty=False, **kwargs
    )


class SaleCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=140)
    description = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    location_text = serializers.CharField(max_length=255)
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    accepted_payment_methods = _payment_methods_field()


class SaleUpdateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=140, required=False)
    description = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    location_text = serializers.CharField(max_length=255, required=False)
    starts_at = serializers.DateTimeField(required=False)
    ends_at = serializers.DateTimeField(required=False)
    accepted_payment_methods = _payment_methods_field(required=False)


class SaleListQuerySerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=SaleStatus.choices, required=False)


class SaleItemCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    description = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    unit_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0.01")
    )
    initial_stock = serializers.IntegerField(min_value=1)
    # La imagen se valida contra Cloudinary en services (INVALID_MEDIA_ASSET).
    image_url = serializers.CharField(max_length=500, required=False, allow_blank=True)
    image_public_id = serializers.CharField(max_length=255, required=False, allow_blank=True)
    max_per_buyer = serializers.IntegerField(min_value=1, required=False)
    display_order = serializers.IntegerField(min_value=0, required=False)
    is_active = serializers.BooleanField(required=False)


class SaleItemUpdateSerializer(serializers.Serializer):
    """Incluye initial_stock y available_stock para que, en una venta publicada, el servicio
    responda STOCK_EDIT_REQUIRES_DELTA en lugar de ignorarlos en silencio."""

    name = serializers.CharField(max_length=120, required=False)
    description = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    unit_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0.01"), required=False
    )
    initial_stock = serializers.IntegerField(min_value=1, required=False)
    available_stock = serializers.IntegerField(min_value=0, required=False)
    image_url = serializers.CharField(max_length=500, required=False, allow_blank=True)
    image_public_id = serializers.CharField(max_length=255, required=False, allow_blank=True)
    max_per_buyer = serializers.IntegerField(min_value=1, required=False)
    display_order = serializers.IntegerField(min_value=0, required=False)
    is_active = serializers.BooleanField(required=False)


class StockAdjustSerializer(serializers.Serializer):
    delta = serializers.IntegerField()


class UploadSignatureRequestSerializer(serializers.Serializer):
    purpose = serializers.ChoiceField(choices=UploadPurpose.choices)


class UploadParamsSerializer(serializers.Serializer):
    """Campos que el frontend copia tal cual al FormData de la subida a Cloudinary."""

    api_key = serializers.CharField()
    timestamp = serializers.IntegerField()
    signature = serializers.CharField()
    folder = serializers.CharField()
    allowed_formats = serializers.CharField()


class UploadSignatureSerializer(serializers.Serializer):
    upload_url = serializers.URLField()
    cloud_name = serializers.CharField()
    max_file_size_bytes = serializers.IntegerField()
    upload_params = UploadParamsSerializer()
