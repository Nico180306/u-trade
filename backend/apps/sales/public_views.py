"""Descubrimiento público de ventas (AllowAny). GET 100% puros (regla 2): solo leen.

Cada petición toma un único `now` y lo usa para filtrar, calcular `phase` y devolver
`server_time`, de modo que la respuesta es coherente consigo misma.
"""

from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.sales import selectors
from apps.sales.serializers import (
    PublicSaleDetailSerializer,
    PublicSaleListResponseSerializer,
    PublicSaleQuerySerializer,
    PublicSaleSummarySerializer,
)

TAG = ["sales-public"]
ERR = ErrorResponseSerializer


class PublicSaleListView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="public_sales_list",
        tags=TAG,
        summary="Ventas públicas reservables (por defecto, las de hoy en Ecuador).",
        parameters=[
            OpenApiParameter(
                "scope",
                OpenApiTypes.STR,
                enum=list(selectors.PUBLIC_SALE_SCOPES),
                description=(
                    "today (por defecto): ventas que se cruzan con el día de hoy en "
                    "America/Guayaquil. upcoming / all: todas las ventas aún reservables."
                ),
            ),
            OpenApiParameter(
                "phase",
                OpenApiTypes.STR,
                enum=[str(phase) for phase in selectors.PUBLIC_SALE_PHASES],
                description="Filtra por fase derivada: UPCOMING o ACTIVE.",
            ),
            OpenApiParameter(
                "seller_id",
                OpenApiTypes.UUID,
                description="Solo las ventas de este vendedor (perfil público).",
            ),
        ],
        responses={200: PublicSaleListResponseSerializer, 400: ERR},
    )
    def get(self, request):
        params = PublicSaleQuerySerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        now = timezone.now()
        sales = selectors.list_public_sales(**params.validated_data, now=now)
        results = PublicSaleSummarySerializer(sales, many=True, context={"now": now}).data
        server_time = PublicSaleListResponseSerializer().fields["server_time"]
        return Response({"server_time": server_time.to_representation(now), "results": results})


class PublicSaleDetailView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="public_sales_retrieve",
        tags=TAG,
        summary="Detalle público de una venta reservable, con sus productos activos.",
        responses={200: PublicSaleDetailSerializer, 404: ERR},
    )
    def get(self, request, id):  # "id": nombre del contrato /sales/{id}/
        now = timezone.now()
        sale = selectors.get_public_sale_detail(id, now=now)
        if sale is None:
            raise NotFound()
        return Response(PublicSaleDetailSerializer(sale, context={"now": now}).data)
