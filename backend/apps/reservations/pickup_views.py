"""Capa HTTP de QR y validación presencial de entregas.

Sin lógica de negocio ni transacciones (Regla 1). El GET del QR es 100% puro (Regla 2).
"""

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.reservations import pickup_services, selectors
from apps.reservations.pickup_serializers import (
    PickupValidationSerializer,
    ReservationQRResponseSerializer,
)
from apps.reservations.serializers import SellerReservationDetailSerializer
from apps.sellers.permissions import IsActiveSeller

BUYER_TAG = ["reservations"]
SELLER_TAG = ["seller-reservations"]
ERR = ErrorResponseSerializer


class ReservationQRView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="reservations_qr_retrieve",
        tags=BUYER_TAG,
        summary="Obtiene el código QR firmado de una reserva confirmada propia.",
        description=(
            "Endpoint 100% de solo lectura. Devuelve el payload QR firmado con HMAC-SHA256 "
            "para reservas propias en estado `CONFIRMED`."
        ),
        responses={
            200: ReservationQRResponseSerializer,
            403: ERR,
            404: ERR,
            409: ERR,
        },
    )
    def get(self, request, id):
        payload = pickup_services.get_buyer_reservation_qr(request.user, id)
        return Response(ReservationQRResponseSerializer(payload).data)


class SellerValidatePickupView(APIView):
    permission_classes = [IsAuthenticated, IsActiveSeller]

    @extend_schema(
        operation_id="seller_reservations_validate_pickup",
        tags=SELLER_TAG,
        summary="Valida un código QR o código manual y marca la reserva como entregada.",
        description=(
            "Acepta exclusivamente `{ qr_payload }` o `{ sale_id, public_code }`. "
            "Solo opera en fases `ACTIVE` o `RECONCILING` sobre reservas `CONFIRMED` de ventas "
            "del vendedor autenticado."
        ),
        request=PickupValidationSerializer,
        responses={
            200: SellerReservationDetailSerializer,
            400: ERR,
            403: ERR,
            404: ERR,
            409: ERR,
        },
    )
    def post(self, request):
        serializer = PickupValidationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = request.user.active_seller_profile
        reservation = pickup_services.validate_pickup_and_deliver(
            profile,
            actor=request.user,
            **serializer.validated_data,
        )
        delivered = selectors.get_seller_reservation(profile, reservation.id)
        return Response(
            SellerReservationDetailSerializer(delivered, context={"now": timezone.now()}).data,
            status=status.HTTP_200_OK,
        )
