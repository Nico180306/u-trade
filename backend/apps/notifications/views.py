"""Capa HTTP de notificaciones Web Push: delega lecturas a selectors y mutaciones a services."""

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.serializers import ErrorResponseSerializer
from apps.notifications import selectors, services
from apps.notifications.serializers import (
    PushConfigSerializer,
    PushPreferencesSerializer,
    PushPreferencesUpdateSerializer,
    PushSubscriptionCreateSerializer,
    PushSubscriptionDeleteSerializer,
    PushSubscriptionSerializer,
)

ERR = ErrorResponseSerializer


class PushConfigView(APIView):
    """Devuelve si Web Push está habilitado y la llave pública VAPID (nunca la privada)."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="notifications_push_config",
        tags=["notifications"],
        summary="Configuración pública de Web Push (VAPID).",
        responses={200: PushConfigSerializer, 403: ERR},
    )
    def get(self, request):
        data = selectors.get_push_config()
        return Response(PushConfigSerializer(data).data)


class PushPreferencesView(APIView):
    """Consulta y actualiza las preferencias push del usuario autenticado."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="notifications_push_preferences_get",
        tags=["notifications"],
        summary="Obtiene las preferencias Web Push del usuario actual.",
        responses={200: PushPreferencesSerializer, 403: ERR},
    )
    def get(self, request):
        data = selectors.get_user_push_preferences(request.user)
        return Response(PushPreferencesSerializer(data).data)

    @extend_schema(
        operation_id="notifications_push_preferences_update",
        tags=["notifications"],
        summary="Actualiza las preferencias Web Push en todas las suscripciones del usuario.",
        request=PushPreferencesUpdateSerializer,
        responses={200: PushPreferencesSerializer, 400: ERR, 403: ERR},
    )
    def patch(self, request):
        serializer = PushPreferencesUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = services.update_push_preferences(request.user, **serializer.validated_data)
        return Response(PushPreferencesSerializer(data).data)


class PushSubscriptionView(APIView):
    """Registra/actualiza o elimina una suscripción Web Push de un dispositivo."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="notifications_push_subscriptions_upsert",
        tags=["notifications"],
        summary="Registra o reasigna una suscripción Web Push para este dispositivo.",
        request=PushSubscriptionCreateSerializer,
        responses={
            200: PushSubscriptionSerializer,
            201: PushSubscriptionSerializer,
            400: ERR,
            403: ERR,
        },
    )
    def post(self, request):
        serializer = PushSubscriptionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data
        keys = validated["keys"]
        user_agent = validated.get("user_agent") or request.META.get("HTTP_USER_AGENT", "")
        subscription, created = services.upsert_push_subscription(
            request.user,
            endpoint=validated["endpoint"],
            p256dh=keys["p256dh"],
            auth=keys["auth"],
            user_agent=user_agent,
            notify_new_reservations=validated.get("notify_new_reservations"),
            notify_active_sales=validated.get("notify_active_sales"),
        )
        return Response(
            PushSubscriptionSerializer(subscription).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @extend_schema(
        operation_id="notifications_push_subscriptions_delete",
        tags=["notifications"],
        summary="Elimina la suscripción Web Push del dispositivo actual (idempotente).",
        parameters=[
            OpenApiParameter(
                name="endpoint",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                required=False,
                description="Endpoint de la suscripción a eliminar (alternativa al cuerpo JSON).",
            )
        ],
        request=PushSubscriptionDeleteSerializer,
        responses={204: None, 400: ERR, 403: ERR},
    )
    def delete(self, request):
        endpoint = ""
        if isinstance(request.data, dict) and request.data.get("endpoint"):
            serializer = PushSubscriptionDeleteSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            endpoint = serializer.validated_data.get("endpoint", "")
        else:
            endpoint = request.query_params.get("endpoint", "")
        services.delete_push_subscription(request.user, endpoint=endpoint)
        return Response(status=status.HTTP_204_NO_CONTENT)
