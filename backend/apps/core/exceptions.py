"""Errores de dominio y formato uniforme de errores de la API: {"code", "message", "details"}."""

import logging
from typing import Any

import sentry_sdk
from django.conf import settings
from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.db import models
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

logger = logging.getLogger(__name__)


class ErrorCode(models.TextChoices):
    """Catálogo único de `code` de error de la API (se publica como enum en OpenAPI).

    Todo código nuevo lanzado con DomainError o por el middleware debe declararse aquí;
    apps/core/tests/test_error_codes.py lo verifica.
    """

    # Genéricos (handler DRF / middleware / vistas de core)
    VALIDATION_ERROR = "VALIDATION_ERROR"
    PARSE_ERROR = "PARSE_ERROR"
    NOT_AUTHENTICATED = "NOT_AUTHENTICATED"
    PERMISSION_DENIED = "PERMISSION_DENIED"
    CSRF_FAILED = "CSRF_FAILED"
    NOT_FOUND = "NOT_FOUND"
    METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"
    NOT_ACCEPTABLE = "NOT_ACCEPTABLE"
    UNSUPPORTED_MEDIA_TYPE = "UNSUPPORTED_MEDIA_TYPE"
    THROTTLED = "THROTTLED"
    INTERNAL_ERROR = "INTERNAL_ERROR"
    FORBIDDEN_PROXY = "FORBIDDEN_PROXY"
    UNAUTHORIZED = "UNAUTHORIZED"
    # Auth Core
    CONSENT_REQUIRED = "CONSENT_REQUIRED"
    DISPOSABLE_EMAIL = "DISPOSABLE_EMAIL"
    EMAIL_ALREADY_REGISTERED = "EMAIL_ALREADY_REGISTERED"
    INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
    INVALID_PASSWORD = "INVALID_PASSWORD"
    INVALID_RESET_TOKEN = "INVALID_RESET_TOKEN"
    # Verificación OTP
    EMAIL_ALREADY_VERIFIED = "EMAIL_ALREADY_VERIFIED"
    UISEK_ALREADY_VERIFIED = "UISEK_ALREADY_VERIFIED"
    UISEK_EMAIL_ALREADY_IN_USE = "UISEK_EMAIL_ALREADY_IN_USE"
    INVALID_UISEK_EMAIL = "INVALID_UISEK_EMAIL"
    OTP_INVALID = "OTP_INVALID"
    OTP_EXPIRED_OR_INVALID = "OTP_EXPIRED_OR_INVALID"
    OTP_LOCKED = "OTP_LOCKED"
    OTP_RATE_LIMITED = "OTP_RATE_LIMITED"
    EMAIL_DELIVERY_FAILED = "EMAIL_DELIVERY_FAILED"
    # Vendedores
    UISEK_NOT_VERIFIED = "UISEK_NOT_VERIFIED"
    ALREADY_A_SELLER = "ALREADY_A_SELLER"
    SELLER_APPLICATION_ALREADY_PENDING = "SELLER_APPLICATION_ALREADY_PENDING"
    SELLER_APPLICATION_NOT_PENDING = "SELLER_APPLICATION_NOT_PENDING"
    REJECTION_REASON_REQUIRED = "REJECTION_REASON_REQUIRED"
    NOT_A_SELLER = "NOT_A_SELLER"
    # Ventas programadas
    INVALID_MEDIA_ASSET = "INVALID_MEDIA_ASSET"
    MEDIA_NOT_CONFIGURED = "MEDIA_NOT_CONFIGURED"
    SALE_PHASE_INVALID = "SALE_PHASE_INVALID"
    SALE_REQUIRES_ITEMS = "SALE_REQUIRES_ITEMS"
    SALE_INVALID_SCHEDULE = "SALE_INVALID_SCHEDULE"
    STOCK_EDIT_REQUIRES_DELTA = "STOCK_EDIT_REQUIRES_DELTA"
    ITEM_HAS_RESERVATIONS = "ITEM_HAS_RESERVATIONS"
    INSUFFICIENT_STOCK = "INSUFFICIENT_STOCK"
    INVALID_STOCK_ADJUSTMENT = "INVALID_STOCK_ADJUSTMENT"
    SELLER_HAS_ACTIVE_SALES = "SELLER_HAS_ACTIVE_SALES"
    # Reservas
    EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED"
    USER_SUSPENDED = "USER_SUSPENDED"
    TOO_MANY_ACTIVE_RESERVATIONS = "TOO_MANY_ACTIVE_RESERVATIONS"
    CANNOT_RESERVE_OWN_SALE = "CANNOT_RESERVE_OWN_SALE"
    MAX_PER_BUYER_EXCEEDED = "MAX_PER_BUYER_EXCEEDED"
    IDEMPOTENCY_KEY_REUSED = "IDEMPOTENCY_KEY_REUSED"
    PUBLIC_CODE_GENERATION_FAILED = "PUBLIC_CODE_GENERATION_FAILED"
    RESERVATION_NOT_CONFIRMED = "RESERVATION_NOT_CONFIRMED"
    CANCELLATION_WINDOW_CLOSED = "CANCELLATION_WINDOW_CLOSED"
    RELEASE_REASON_REQUIRED = "RELEASE_REASON_REQUIRED"
    RELEASE_LOCK_ACTIVE = "RELEASE_LOCK_ACTIVE"
    # Validación QR y entrega presencial
    QR_INVALID_FORMAT = "QR_INVALID_FORMAT"
    QR_INVALID_SIGNATURE = "QR_INVALID_SIGNATURE"
    QR_INVALID_OWNER = "QR_INVALID_OWNER"
    PICKUP_CODE_NOT_FOUND = "PICKUP_CODE_NOT_FOUND"
    ALREADY_DELIVERED = "ALREADY_DELIVERED"
    # Penalizaciones
    STRIKE_VOIDED = "STRIKE_VOIDED"
    STRIKE_ALREADY_VOIDED = "STRIKE_ALREADY_VOIDED"
    VOID_REASON_REQUIRED = "VOID_REASON_REQUIRED"
    DISPUTE_ALREADY_EXISTS = "DISPUTE_ALREADY_EXISTS"
    DISPUTE_WINDOW_CLOSED = "DISPUTE_WINDOW_CLOSED"
    DISPUTE_NOT_OPEN = "DISPUTE_NOT_OPEN"
    RESOLUTION_NOTE_REQUIRED = "RESOLUTION_NOTE_REQUIRED"
    # Reseñas verificadas y moderación
    RESERVATION_NOT_DELIVERED = "RESERVATION_NOT_DELIVERED"
    REVIEW_ALREADY_EXISTS = "REVIEW_ALREADY_EXISTS"
    SELLER_COOLDOWN_30D = "SELLER_COOLDOWN_30D"
    CANNOT_REVIEW_OWN_SALE = "CANNOT_REVIEW_OWN_SALE"
    MODERATION_REASON_REQUIRED = "MODERATION_REASON_REQUIRED"
    REVIEW_ALREADY_HIDDEN = "REVIEW_ALREADY_HIDDEN"
    REVIEW_NOT_HIDDEN = "REVIEW_NOT_HIDDEN"
    # Reportes
    REPORT_ALREADY_EXISTS = "REPORT_ALREADY_EXISTS"
    CANNOT_REPORT_OWN_TARGET = "CANNOT_REPORT_OWN_TARGET"
    REPORT_NOT_OPEN = "REPORT_NOT_OPEN"


class DomainError(Exception):
    """Error de regla de negocio lanzado desde services.py y traducido a HTTP por el handler."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


def error_payload(code: str, message: str, details: dict[str, Any] | None = None) -> dict:
    return {"code": code, "message": message, "details": details or {}}


_DRF_ERRORS: dict[type[exceptions.APIException], tuple[str, str]] = {
    exceptions.ValidationError: ("VALIDATION_ERROR", "Los datos enviados no son válidos."),
    exceptions.ParseError: ("PARSE_ERROR", "El cuerpo de la petición no es JSON válido."),
    exceptions.NotAuthenticated: ("NOT_AUTHENTICATED", "Debes iniciar sesión."),
    exceptions.AuthenticationFailed: ("NOT_AUTHENTICATED", "Debes iniciar sesión."),
    exceptions.PermissionDenied: ("PERMISSION_DENIED", "No tienes permiso para esta acción."),
    exceptions.NotFound: ("NOT_FOUND", "Recurso no encontrado."),
    exceptions.MethodNotAllowed: ("METHOD_NOT_ALLOWED", "Método HTTP no permitido."),
    exceptions.NotAcceptable: ("NOT_ACCEPTABLE", "Formato de respuesta no soportado."),
    exceptions.UnsupportedMediaType: ("UNSUPPORTED_MEDIA_TYPE", "Tipo de contenido no soportado."),
    exceptions.Throttled: ("THROTTLED", "Demasiadas solicitudes. Intenta más tarde."),
}


def _code_and_message(exc: exceptions.APIException) -> tuple[str, str]:
    if isinstance(exc, exceptions.PermissionDenied) and str(exc.detail).startswith("CSRF Failed"):
        return "CSRF_FAILED", "Token CSRF ausente o inválido."
    for exc_class, mapping in _DRF_ERRORS.items():
        if isinstance(exc, exc_class):
            return mapping
    return str(exc.default_code).upper(), str(exc.detail)


def _details(exc: exceptions.APIException, data: Any) -> dict[str, Any]:
    if isinstance(exc, exceptions.ValidationError):
        return data if isinstance(data, dict) else {"non_field_errors": data}
    if isinstance(exc, exceptions.Throttled) and exc.wait is not None:
        return {"wait_seconds": int(exc.wait)}
    return {}


def custom_exception_handler(exc: Exception, context: dict) -> Response | None:
    if isinstance(exc, DomainError):
        return Response(error_payload(exc.code, exc.message, exc.details), status=exc.status_code)

    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, DjangoPermissionDenied):
        exc = exceptions.PermissionDenied()

    response = drf_exception_handler(exc, context)
    if response is None:
        logger.exception("Excepción no controlada en la API", exc_info=exc)
        sentry_sdk.capture_exception(exc)
        if settings.DEBUG:
            return None
        return Response(
            error_payload("INTERNAL_ERROR", "Error interno del servidor."),
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    code, message = _code_and_message(exc)
    response.data = error_payload(code, message, _details(exc, response.data))
    return response
