"""Capa HTTP de reservas: valida formato -> invoca services/selectors -> serializa.

- Comprador: IsAuthenticated; solo ve y cancela sus reservas (ajenas -> 404 NOT_FOUND).
- Vendedor: IsAuthenticated + IsActiveSeller; solo ve y libera reservas de sus ventas.
- Los GET solo usan selectors (cero escrituras, Regla 2) y devuelven `server_time` (Regla 5).
- Las mutaciones van con sesión + CSRF (SessionAuthentication de DRF lo exige).
"""

from django.utils import timezone
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.reservations import selectors, services
from apps.reservations.serializers import (
    ReservationCreateSerializer,
    ReservationDetailSerializer,
    ReservationListResponseSerializer,
    ReservationReleaseSerializer,
    SellerReservationDetailSerializer,
    SellerReservationListResponseSerializer,
)
from apps.sellers.permissions import IsActiveSeller

BUYER_TAG = ["reservations"]
SELLER_TAG = ["seller-reservations"]
ERR = ErrorResponseSerializer


def _context() -> dict:
    """Un único `now` por petición para todos los campos derivados y server_time."""
    return {"now": timezone.now()}


# --- Comprador -------------------------------------------------------------------------------


class BuyerReservationView(APIView):
    permission_classes = [IsAuthenticated]

    def detail_response(self, request, reservation_id, *, status_code=status.HTTP_200_OK):
        reservation = selectors.get_buyer_reservation(request.user, reservation_id)
        if reservation is None:
            raise NotFound()
        return Response(
            ReservationDetailSerializer(reservation, context=_context()).data, status=status_code
        )


class ReservationCreateView(BuyerReservationView):
    @extend_schema(
        operation_id="reservations_create",
        tags=BUYER_TAG,
        summary="Crea una reserva (idempotente por client_request_id).",
        description=(
            "201 si se creó. 200 si el mismo comprador repite el mismo `client_request_id` con "
            "el mismo payload (devuelve la reserva original sin volver a descontar stock). "
            "Mismo `client_request_id` con otro payload: 409 IDEMPOTENCY_KEY_REUSED."
        ),
        request=ReservationCreateSerializer,
        responses={
            201: ReservationDetailSerializer,
            200: OpenApiResponse(ReservationDetailSerializer, description="Reintento idempotente."),
            400: ERR,
            403: ERR,
            404: ERR,
            409: ERR,
            503: ERR,
        },
    )
    def post(self, request):
        serializer = ReservationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reservation, created = services.create_reservation(
            request.user, **serializer.validated_data
        )
        return self.detail_response(
            request,
            reservation.id,
            status_code=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class MyReservationsView(BuyerReservationView):
    @extend_schema(
        operation_id="reservations_me_list",
        tags=BUYER_TAG,
        summary="Mis pedidos, del más reciente al más antiguo.",
        responses={200: ReservationListResponseSerializer, 403: ERR},
    )
    def get(self, request):
        context = _context()
        payload = {
            "server_time": context["now"],
            "results": selectors.list_buyer_reservations(request.user),
        }
        return Response(ReservationListResponseSerializer(payload, context=context).data)


class ReservationDetailView(BuyerReservationView):
    @extend_schema(
        operation_id="reservations_retrieve",
        tags=BUYER_TAG,
        summary="Detalle de una reserva propia.",
        responses={200: ReservationDetailSerializer, 403: ERR, 404: ERR},
    )
    def get(self, request, id):
        return self.detail_response(request, id)


class ReservationCancelView(BuyerReservationView):
    @extend_schema(
        operation_id="reservations_cancel",
        tags=BUYER_TAG,
        summary="Cancela una reserva propia hasta 30 min antes del fin de la venta (sin strike).",
        request=None,
        responses={200: ReservationDetailSerializer, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id):
        services.cancel_reservation_by_buyer(request.user, id)
        return self.detail_response(request, id)


# --- Vendedor --------------------------------------------------------------------------------


class SellerReservationsBaseView(APIView):
    permission_classes = [IsAuthenticated, IsActiveSeller]

    def seller_profile(self, request):
        return request.user.active_seller_profile


class SellerSaleReservationsView(SellerReservationsBaseView):
    @extend_schema(
        operation_id="seller_sale_reservations_list",
        tags=SELLER_TAG,
        summary="Reservas de una venta propia, en orden de llegada.",
        responses={200: SellerReservationListResponseSerializer, 403: ERR, 404: ERR},
    )
    def get(self, request, id):
        profile = self.seller_profile(request)
        if not selectors.seller_owns_sale(profile, id):
            raise NotFound()
        context = _context()
        payload = {
            "server_time": context["now"],
            "results": selectors.list_sale_reservations_for_seller(profile, id),
        }
        return Response(SellerReservationListResponseSerializer(payload, context=context).data)


class SellerReservationReleaseView(SellerReservationsBaseView):
    @extend_schema(
        operation_id="seller_reservations_release",
        tags=SELLER_TAG,
        summary="Libera una reserva (solo venta ACTIVE y tras el candado de 30 min; 0 strikes).",
        request=ReservationReleaseSerializer,
        responses={
            200: SellerReservationDetailSerializer,
            400: ERR,
            403: ERR,
            404: ERR,
            409: ERR,
        },
    )
    def post(self, request, id):
        serializer = ReservationReleaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = self.seller_profile(request)
        services.release_reservation_by_seller(
            profile, id, reason=serializer.validated_data["reason"]
        )
        reservation = selectors.get_seller_reservation(profile, id)
        return Response(SellerReservationDetailSerializer(reservation, context=_context()).data)
