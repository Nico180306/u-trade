"""Capa HTTP de penalizaciones: valida formato -> invoca services/selectors -> serializa.

- GET /api/v1/penalties/me/: 100% solo lectura (Regla 2). Proyecta las ausencias pendientes sin
  materializarlas y devuelve `server_time` (Regla 5).
- POST /api/v1/penalties/{id}/dispute/: {id} es el strike. Sesión + CSRF; strike ajeno o
  inexistente -> 404 NOT_FOUND.
"""

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.penalties import selectors, services
from apps.penalties.serializers import (
    DisputeCreatedSerializer,
    DisputeCreateSerializer,
    PenaltiesOverviewSerializer,
)

TAGS = ["penalties"]
ERR = ErrorResponseSerializer


class MyPenaltiesView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="penalties_me",
        tags=TAGS,
        summary="Mis strikes, suspensiones y disputas (solo lectura).",
        description=(
            "Incluye la proyección de ausencias pendientes: reservas CONFIRMED en ventas CLOSED "
            "que el sistema aún no materializó como NO_SHOW. Este GET nunca las materializa."
        ),
        responses={200: PenaltiesOverviewSerializer, 403: ERR},
    )
    def get(self, request):
        now = timezone.now()
        overview = selectors.penalties_overview(request.user, now)
        return Response(PenaltiesOverviewSerializer(overview, context={"now": now}).data)


class StrikeDisputeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="penalties_dispute_create",
        tags=TAGS,
        summary="Disputa un strike propio dentro de las 72 h siguientes a su emisión.",
        description=(
            "Antes de validar, materializa las ausencias pendientes del comprador (se confirman "
            "aunque la disputa falle). 409: STRIKE_VOIDED, DISPUTE_ALREADY_EXISTS o "
            "DISPUTE_WINDOW_CLOSED (details.dispute_deadline_at)."
        ),
        request=DisputeCreateSerializer,
        responses={201: DisputeCreatedSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request, id):
        serializer = DisputeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dispute = services.create_noshow_dispute(
            request.user, id, reason=serializer.validated_data["reason"]
        )
        return Response(
            DisputeCreatedSerializer(dispute, context={"now": timezone.now()}).data,
            status=status.HTTP_201_CREATED,
        )
