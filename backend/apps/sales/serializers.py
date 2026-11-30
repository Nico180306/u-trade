"""Validación de formato y serialización de ventas. Sin reglas de negocio (viven en services)."""

from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.sales.media import UploadPurpose
from apps.sales.models import PaymentMethod, SaleItem, SaleStatus, ScheduledSale
from apps.sales.selectors import PUBLIC_SALE_PHASES, PUBLIC_SALE_SCOPES, sale_phase
from apps.sellers.models import SellerProfile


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


# --- Descubrimiento público (AllowAny) ---------------------------------------------------------
# Privacidad LOPDP: ningún serializer público incluye contact_phone, email, uisek_email ni el
# usuario del vendedor. Los totales se calculan sobre `active_items`, que ya viene precargado por
# los selectores públicos, así que no generan consultas extra.


class PublicSaleQuerySerializer(serializers.Serializer):
    """Parámetros de GET /api/v1/sales/. Un valor inválido responde 400 VALIDATION_ERROR."""

    scope = serializers.ChoiceField(choices=PUBLIC_SALE_SCOPES, required=False, default="today")
    phase = serializers.ChoiceField(choices=PUBLIC_SALE_PHASES, required=False)
    seller_id = serializers.UUIDField(required=False)


class PublicSaleSellerSerializer(serializers.ModelSerializer):
    class Meta:
        model = SellerProfile
        fields = ["id", "venture_name", "logo_url", "avg_rating", "reviews_count", "releases_count"]
        read_only_fields = fields


class PublicSaleItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SaleItem
        fields = [
            "id",
            "name",
            "description",
            "unit_price",
            "image_url",
            "available_stock",
            "max_per_buyer",
            "display_order",
        ]
        read_only_fields = fields


class PublicSaleSummarySerializer(serializers.ModelSerializer):
    # `phase` usa el mismo `now` de la petición (contexto "now") que el filtro y server_time.

    phase = serializers.SerializerMethodField()
    total_available_stock = serializers.SerializerMethodField()
    items_count = serializers.SerializerMethodField()
    min_unit_price = serializers.SerializerMethodField()
    cover_image_url = serializers.SerializerMethodField()
    seller = PublicSaleSellerSerializer(read_only=True)

    class Meta:
        model = ScheduledSale
        fields = [
            "id",
            "title",
            "description",
            "location_text",
            "starts_at",
            "ends_at",
            "phase",
            "accepted_payment_methods",
            "total_available_stock",
            "items_count",
            "min_unit_price",
            "cover_image_url",
            "seller",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.ChoiceField(choices=PUBLIC_SALE_PHASES))
    def get_phase(self, obj) -> str:
        return sale_phase(obj, self.context.get("now"))

    @extend_schema_field(serializers.IntegerField())
    def get_total_available_stock(self, obj) -> int:
        return sum(item.available_stock for item in obj.active_items)

    @extend_schema_field(serializers.IntegerField())
    def get_items_count(self, obj) -> int:
        return len(obj.active_items)

    @extend_schema_field(serializers.DecimalField(max_digits=10, decimal_places=2, allow_null=True))
    def get_min_unit_price(self, obj) -> str | None:
        prices = [item.unit_price for item in obj.active_items]
        return f"{min(prices):.2f}" if prices else None

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_cover_image_url(self, obj) -> str | None:
        return next((item.image_url for item in obj.active_items if item.image_url), None)


class PublicSaleDetailSerializer(PublicSaleSummarySerializer):
    server_time = serializers.SerializerMethodField()
    items = PublicSaleItemSerializer(source="active_items", many=True, read_only=True)

    class Meta(PublicSaleSummarySerializer.Meta):
        fields = [*PublicSaleSummarySerializer.Meta.fields, "server_time", "items"]
        read_only_fields = fields

    @extend_schema_field(serializers.DateTimeField())
    def get_server_time(self, obj) -> str:
        return serializers.DateTimeField().to_representation(self.context["now"])


class PublicSaleListResponseSerializer(serializers.Serializer):
    server_time = serializers.DateTimeField()
    results = PublicSaleSummarySerializer(many=True)
