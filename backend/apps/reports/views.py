"""Capa HTTP de reportes: solo POST /api/v1/reports/ (sesión + CSRF). No hay listado ni
detalle por API: la gestión es exclusiva desde Django Admin (blueprint §3). Sin correos."""

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.reports import services
from apps.reports.serializers import ReportCreatedSerializer, ReportCreateSerializer

ERR = ErrorResponseSerializer


class ReportCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="reports_create",
        tags=["reports"],
        summary="Reporta un emprendimiento, una venta o una reseña.",
        description=(
            "404 NOT_FOUND si el elemento no existe o no es visible públicamente; 403 "
            "CANNOT_REPORT_OWN_TARGET si es propio; 409 REPORT_ALREADY_EXISTS si ya tienes un "
            "reporte abierto sobre el mismo elemento."
        ),
        request=ReportCreateSerializer,
        responses={201: ReportCreatedSerializer, 400: ERR, 403: ERR, 404: ERR, 409: ERR},
    )
    def post(self, request):
        serializer = ReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = services.create_report(request.user, **serializer.validated_data)
        return Response(ReportCreatedSerializer(report).data, status=status.HTTP_201_CREATED)
