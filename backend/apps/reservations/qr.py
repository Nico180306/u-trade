"""Firma y verificación HMAC-SHA256 de códigos QR de entrega presencial (blueprint §7).

Formato emitido (4 segmentos, sin exponer `qr_nonce`):
    UTRADE:v1:<reservation_uuid>:<hmac_sha256_b64url>

Firma:
    HMAC-SHA256(key=settings.QR_SIGNING_SECRET, msg="v1:<reservation_uuid>:<qr_nonce>")
    codificada en base64url sin padding `=` y verificada en tiempo constante con
    `hmac.compare_digest`.
"""

import base64
import hashlib
import hmac
import re
import uuid

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from rest_framework import status

from apps.core.exceptions import DomainError
from apps.reservations.models import Reservation

QR_PREFIX = "UTRADE"
QR_VERSION = "v1"
_SIGNATURE_RE = re.compile(r"^[A-Za-z0-9_-]+$")


def _invalid_format() -> DomainError:
    return DomainError(
        "QR_INVALID_FORMAT",
        "El código QR no tiene un formato válido.",
        status_code=status.HTTP_400_BAD_REQUEST,
    )


def _compute_signature(reservation_id: uuid.UUID, qr_nonce: uuid.UUID) -> str:
    secret = settings.QR_SIGNING_SECRET
    if not secret:
        raise ImproperlyConfigured("QR_SIGNING_SECRET no está configurado.")
    message = f"{QR_VERSION}:{reservation_id}:{qr_nonce}".encode()
    digest = hmac.new(secret.encode(), message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def build_qr_payload(reservation: Reservation) -> str:
    """Construye `UTRADE:v1:<reservation_id>:<firma_hmac>` sin exponer `qr_nonce`."""
    signature = _compute_signature(reservation.id, reservation.qr_nonce)
    return f"{QR_PREFIX}:{QR_VERSION}:{reservation.id}:{signature}"


def parse_qr_payload(payload: str) -> tuple[uuid.UUID, str]:
    """Valida prefijo, versión, UUID y estructura de firma; lanza 400 QR_INVALID_FORMAT si falla."""
    if not isinstance(payload, str):
        raise _invalid_format()
    parts = payload.strip().split(":")
    if len(parts) != 4 or parts[0] != QR_PREFIX or parts[1] != QR_VERSION:
        raise _invalid_format()
    try:
        reservation_id = uuid.UUID(parts[2])
    except ValueError:
        raise _invalid_format() from None
    signature = parts[3]
    if not _SIGNATURE_RE.fullmatch(signature):
        raise _invalid_format()
    return reservation_id, signature


def verify_reservation_qr(reservation: Reservation, signature: str) -> bool:
    """Verifica la firma HMAC-SHA256 de la reserva en tiempo constante."""
    if not isinstance(signature, str) or not signature:
        return False
    expected = _compute_signature(reservation.id, reservation.qr_nonce)
    return hmac.compare_digest(expected, signature)
