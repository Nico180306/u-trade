"""Capa HTTP de reseñas: valida formato -> invoca services/selectors -> serializa.

- POST /api/v1/reservations/{id}/review/: comprador dueño, sesión + CSRF. {id} es la reserva;
  ajena o inexistente -> 404 NOT_FOUND. Sin correos.
- GET /api/v1/sellers/{id}/reviews/: público (GUEST). 100% solo lectura (Regla 2). Solo reseñas
  no ocultas de un vendedor activo (404 si no existe o está inactivo), paginado con limit/offset
  (por defecto 20, máximo 50) y ordenado por -created_at.
"""

from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.generics import ListAPIView
from rest_framework.pagination import LimitOffsetPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.reviews import selectors, services
from apps.reviews.serializers import (
    PublicReviewSerializer,
    ReviewCreatedSerializer,
    ReviewCreateSerializer,
)
from apps.sellers.selectors import get_public_seller_profile

TAGS = ["reviews"]
ERR = ErrorResponseSerializer


class ReviewPagination(LimitOffsetPagination):
    """Paginación local de este endpoint (el proyecto no tiene paginación global)."""

    default_limit = 20
    max_limit = 50


class ReservationReviewCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="reservations_review_create",
        tags=TAGS,
        summary="Califica un pedido entregado (reseña verificada 1:1).",
        description=(
            "Solo el comprador dueño de una reserva DELIVERED. 403 CANNOT_REVIEW_OWN_SALE; "
            "404 NOT_FOUND si la reserva no es tuya; 409 RESERVATION_NOT_DELIVERED, "
            "REVIEW_ALREADY_EXISTS o SELLER_COOLDOWN_30D (details.cooldown_until): máximo 1 "
            "reseña por emprendimiento cada 30 días."
        ),
        request=ReviewCreateSerializer,
        responses={201: ReviewCreatedSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id):  # "id": nombre del contrato /reservations/{id}/review/
        serializer = ReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        review = services.create_review(request.user, id, **serializer.validated_data)
        return Response(ReviewCreatedSerializer(review).data, status=status.HTTP_201_CREATED)


class SellerReviewsListView(ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = PublicReviewSerializer
    pagination_class = ReviewPagination

    @extend_schema(
        operation_id="sellers_reviews_list",
        tags=TAGS,
        summary="Reseñas visibles de un emprendimiento (público).",
        description=(
            "Ordenadas de la más reciente a la más antigua. Paginación limit/offset: limit por "
            "defecto 20, máximo 50. Del comprador solo se muestra el primer nombre y la "
            "insignia de comprador UISEK verificado."
        ),
        responses={
            200: PublicReviewSerializer(many=True),
            404: OpenApiResponse(ERR, description="NOT_FOUND: no existe o no está activo."),
        },
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        profile = get_public_seller_profile(self.kwargs["id"])
        if profile is None:
            raise NotFound()
        return selectors.list_public_seller_reviews(profile.pk)
