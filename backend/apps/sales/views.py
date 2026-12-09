"""Capa HTTP de ventas: valida formato -> invoca services/selectors -> serializa.

Todos los endpoints son de vendedor ([IsAuthenticated, IsActiveSeller]) y exigen que la venta sea
suya; si no lo es, responden 404 NOT_FOUND. Los GET solo usan selectors (cero escrituras).
"""

from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.core.throttling import ClientIPRateThrottle
from apps.sales import media, selectors, services
from apps.sales.serializers import (
    SaleCreateSerializer,
    SaleItemCreateSerializer,
    SaleItemSerializer,
    SaleItemUpdateSerializer,
    SaleListQuerySerializer,
    SaleSerializer,
    SaleUpdateSerializer,
    StockAdjustSerializer,
    UploadSignatureRequestSerializer,
    UploadSignatureSerializer,
)
from apps.sellers.permissions import IsActiveSeller

TAG = ["sales"]
ERR = ErrorResponseSerializer
NO_CONTENT = OpenApiResponse(description="Sin contenido.")


class SellerSalesView(APIView):
    """Base: permisos de vendedor activo y utilidades de lectura con propiedad estricta."""

    permission_classes = [IsAuthenticated, IsActiveSeller]

    def seller_profile(self, request):
        return request.user.active_seller_profile

    def sale_or_404(self, request, sale_id):
        sale = selectors.get_seller_sale(self.seller_profile(request), sale_id)
        if sale is None:
            raise NotFound()
        return sale

    def sale_response(self, request, sale_id, *, status_code=status.HTTP_200_OK) -> Response:
        """Relee la venta con sus ítems (sin N+1) para responder el estado ya confirmado."""
        sale = self.sale_or_404(request, sale_id)
        return Response(SaleSerializer(sale).data, status=status_code)


class SaleListCreateView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sales_list",
        tags=TAG,
        summary="Ventas del vendedor, de la más reciente a la más antigua.",
        parameters=[SaleListQuerySerializer],
        responses={200: SaleSerializer(many=True), 400: ERR, 403: ERR},
    )
    def get(self, request):
        query = SaleListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        sales = selectors.list_seller_sales(
            self.seller_profile(request), status=query.validated_data.get("status")
        )
        return Response(SaleSerializer(sales, many=True).data)

    @extend_schema(
        operation_id="seller_sales_create",
        tags=TAG,
        summary="Crea una venta en borrador.",
        request=SaleCreateSerializer,
        responses={201: SaleSerializer, 400: ERR, 403: ERR},
    )
    def post(self, request):
        serializer = SaleCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sale = services.create_sale(self.seller_profile(request), **serializer.validated_data)
        return self.sale_response(request, sale.id, status_code=status.HTTP_201_CREATED)


class SaleDetailView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sales_retrieve",
        tags=TAG,
        responses={200: SaleSerializer, 403: ERR, 404: ERR},
    )
    def get(self, request, id):
        return self.sale_response(request, id)

    @extend_schema(
        operation_id="seller_sales_update",
        tags=TAG,
        summary="Edita una venta (no si está cancelada o ya terminó).",
        request=SaleUpdateSerializer,
        responses={200: SaleSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def patch(self, request, id):
        serializer = SaleUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        services.update_sale(self.seller_profile(request), id, **serializer.validated_data)
        return self.sale_response(request, id)


class SalePublishView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sales_publish",
        tags=TAG,
        summary="Publica un borrador con al menos un producto activo.",
        request=None,
        responses={200: SaleSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id):
        services.publish_sale(self.seller_profile(request), id)
        return self.sale_response(request, id)


class SaleCancelView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sales_cancel",
        tags=TAG,
        summary="Cancela un borrador o una venta publicada que no ha terminado.",
        request=None,
        responses={200: SaleSerializer, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id):
        profile = self.seller_profile(request)
        services.cancel_sale(id, actor=request.user, seller_profile=profile)
        return self.sale_response(request, id)


class SaleDuplicateView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sales_duplicate",
        tags=TAG,
        summary="Duplica la venta y sus productos activos en un nuevo borrador.",
        request=None,
        responses={201: SaleSerializer, 403: ERR, 404: ERR},
    )
    def post(self, request, id):
        clone = services.duplicate_sale(self.seller_profile(request), id)
        return self.sale_response(request, clone.id, status_code=status.HTTP_201_CREATED)


class SaleItemListCreateView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sale_items_list",
        tags=TAG,
        responses={200: SaleItemSerializer(many=True), 403: ERR, 404: ERR},
    )
    def get(self, request, id):
        profile = self.seller_profile(request)
        self.sale_or_404(request, id)
        return Response(SaleItemSerializer(selectors.list_sale_items(profile, id), many=True).data)

    @extend_schema(
        operation_id="seller_sale_items_create",
        tags=TAG,
        request=SaleItemCreateSerializer,
        responses={201: SaleItemSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id):
        serializer = SaleItemCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = services.create_sale_item(
            self.seller_profile(request), id, **serializer.validated_data
        )
        return Response(SaleItemSerializer(item).data, status=status.HTTP_201_CREATED)


class SaleItemDetailView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sale_items_update",
        tags=TAG,
        summary="Edita un producto. En venta publicada el stock solo cambia con adjust-stock.",
        request=SaleItemUpdateSerializer,
        responses={200: SaleItemSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def patch(self, request, id, item_id):
        serializer = SaleItemUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        item = services.update_sale_item(
            self.seller_profile(request), id, item_id, **serializer.validated_data
        )
        return Response(SaleItemSerializer(item).data)

    @extend_schema(
        operation_id="seller_sale_items_delete",
        tags=TAG,
        responses={204: NO_CONTENT, 403: ERR, 404: ERR, 409: ERR},
    )
    def delete(self, request, id, item_id):
        services.delete_sale_item(self.seller_profile(request), id, item_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SaleItemAdjustStockView(SellerSalesView):
    @extend_schema(
        operation_id="seller_sale_items_adjust_stock",
        tags=TAG,
        summary="Suma o resta stock (delta) en una venta publicada que no ha terminado.",
        request=StockAdjustSerializer,
        responses={200: SaleItemSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id, item_id):
        serializer = StockAdjustSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = services.adjust_sale_item_stock(
            self.seller_profile(request), id, item_id, serializer.validated_data["delta"]
        )
        return Response(SaleItemSerializer(item).data)


class UploadSignatureView(APIView):
    """Firma una subida directa a Cloudinary.

    - `avatars`: cualquier usuario autenticado (hasta 1 MB).
    - `sales` y `logos`: solo vendedores activos (hasta 3 MB).

    El frontend debe enviar a upload_url un FormData con file más cada clave de upload_params,
    tal cual y sin agregar ningún otro campo.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [ClientIPRateThrottle]
    throttle_scope = "media_signature"

    @extend_schema(
        operation_id="media_upload_signature",
        tags=["media"],
        summary="Firma una subida directa de imagen a Cloudinary (jpg, png, webp).",
        request=UploadSignatureRequestSerializer,
        responses={200: UploadSignatureSerializer, 400: ERR, 403: ERR, 429: ERR, 503: ERR},
    )
    def post(self, request):
        serializer = UploadSignatureRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = media.generate_cloudinary_upload_signature(
            request.user, purpose=serializer.validated_data["purpose"]
        )
        return Response(UploadSignatureSerializer(data).data)
