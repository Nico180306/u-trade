"""Servicio atómico de validación QR / código manual y entrega presencial (blueprint §5 y §7).

Jerarquía global de locks (coherente con `apps.reservations.services`):
    User (`lock_user_key_share(actor.pk)`)
        → ScheduledSale (`select_for_update()`)
        → Reservation (`select_for_update(of=("self",))`)

Seguridad en modo QR:
- Se verifica la firma HMAC-SHA256 antes de comprobar pertenencia (`400 QR_INVALID_SIGNATURE`
  antes que `403 QR_INVALID_OWNER`) para impedir enumeración de UUIDs de otros vendedores con
  firmas falsas.
- `qr_nonce` jamás se expone en errores, respuestas ni metadatos de auditoría.
"""

import uuid

from django.db import transaction
from django.utils import timezone
from rest_framework import status

from apps.accounts.models import User
from apps.core.exceptions import DomainError
from apps.core.services import record_audit
from apps.reservations import selectors
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.qr import build_qr_payload, parse_qr_payload, verify_reservation_qr
from apps.reservations.services import lock_user_key_share
from apps.sales.models import SalePhase, SaleStatus, ScheduledSale
from apps.sales.selectors import sale_phase
from apps.sellers.models import SellerProfile

_DELIVERABLE_PHASES = (SalePhase.ACTIVE, SalePhase.RECONCILING)


def _validation_error(message: str) -> DomainError:
    return DomainError(
        "VALIDATION_ERROR",
        "Los datos enviados no son válidos.",
        status_code=status.HTTP_400_BAD_REQUEST,
        details={"non_field_errors": [message]},
    )


def _not_found(message: str = "Reserva no encontrada.") -> DomainError:
    return DomainError("NOT_FOUND", message, status_code=status.HTTP_404_NOT_FOUND)


def _invalid_signature() -> DomainError:
    return DomainError(
        "QR_INVALID_SIGNATURE",
        "La firma del código QR no es válida.",
        status_code=status.HTTP_400_BAD_REQUEST,
    )


def _parse_uuid(value, field: str) -> uuid.UUID:
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        raise DomainError(
            "VALIDATION_ERROR",
            "Los datos enviados no son válidos.",
            status_code=status.HTTP_400_BAD_REQUEST,
            details={field: ["Debe ser un UUID válido."]},
        ) from None


def _iso_utc(dt) -> str | None:
    if dt is None:
        return None
    return dt.isoformat().replace("+00:00", "Z")


def get_buyer_reservation_qr(buyer: User, reservation_id: uuid.UUID) -> dict:
    """Solo lectura (0 escrituras): devuelve el payload QR firmado de una reserva CONFIRMED."""
    reservation = selectors.get_buyer_reservation(buyer, reservation_id)
    if reservation is None:
        raise _not_found()
    if reservation.status != ReservationStatus.CONFIRMED:
        raise DomainError(
            "RESERVATION_NOT_CONFIRMED",
            "Solo las reservas confirmadas tienen un código QR activo.",
            status_code=status.HTTP_409_CONFLICT,
            details={"status": reservation.status},
        )
    return {
        "reservation_id": reservation.id,
        "public_code": reservation.public_code,
        "qr_payload": build_qr_payload(reservation),
        "server_time": timezone.now(),
    }


def validate_pickup_and_deliver(
    seller_profile: SellerProfile,
    *,
    actor: User,
    qr_payload: str | None = None,
    sale_id: uuid.UUID | None = None,
    public_code: str | None = None,
) -> Reservation:
    """Valida QR o código manual y transiciona la reserva de CONFIRMED a DELIVERED."""
    has_qr = qr_payload is not None and (
        not isinstance(qr_payload, str) or bool(qr_payload.strip())
    )
    has_sale_id = sale_id is not None and (not isinstance(sale_id, str) or bool(sale_id.strip()))
    has_public_code = public_code is not None and (
        not isinstance(public_code, str) or bool(public_code.strip())
    )

    if has_qr and (has_sale_id or has_public_code):
        raise _validation_error(
            "Envía únicamente qr_payload o la combinación sale_id y public_code, no ambos."
        )
    if has_qr:
        method = "qr"
    elif has_sale_id and has_public_code:
        method = "manual_code"
    else:
        raise _validation_error("Debes enviar qr_payload o la combinación sale_id y public_code.")

    # Lectura previa SIN lock para resolver (reservation_id, resolved_sale_id).
    signature: str | None = None
    if method == "qr":
        reservation_id, signature = parse_qr_payload(qr_payload)  # type: ignore[arg-type]
        candidate = Reservation.objects.select_related("sale").filter(pk=reservation_id).first()
        if candidate is None:
            raise _not_found()
        # Verificar firma HMAC ANTES de revelar pertenencia (anti-enumeración de UUIDs).
        if not verify_reservation_qr(candidate, signature):
            raise _invalid_signature()
        if candidate.sale.seller_id != seller_profile.id:
            raise DomainError(
                "QR_INVALID_OWNER",
                "Este código QR pertenece a otra tienda.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        resolved_sale_id = candidate.sale_id
    else:
        parsed_sale_id = _parse_uuid(sale_id, "sale_id")
        normalized_code = public_code.strip().upper() if isinstance(public_code, str) else ""
        if not normalized_code:
            raise _validation_error(
                "Debes enviar qr_payload o la combinación sale_id y public_code."
            )
        if not ScheduledSale.objects.filter(pk=parsed_sale_id, seller=seller_profile).exists():
            raise _not_found("Venta no encontrada.")
        resolved_id = (
            Reservation.objects.filter(sale_id=parsed_sale_id, public_code=normalized_code)
            .values_list("id", flat=True)
            .first()
        )
        if resolved_id is None:
            raise DomainError(
                "PICKUP_CODE_NOT_FOUND",
                "No se encontró ninguna reserva con ese código en esta venta.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        reservation_id = resolved_id
        resolved_sale_id = parsed_sale_id

    # Bloque atómico respetando la jerarquía global de locks.
    with transaction.atomic():
        lock_user_key_share(actor.pk)
        sale = (
            ScheduledSale.objects.select_for_update()
            .filter(pk=resolved_sale_id, seller=seller_profile)
            .first()
        )
        if sale is None:
            raise _not_found("Venta no encontrada.")
        reservation = (
            Reservation.objects.select_for_update(of=("self",))
            .select_related("buyer", "sale")
            .filter(pk=reservation_id, sale=sale)
            .first()
        )
        if reservation is None:
            raise _not_found()

        if method == "qr" and not verify_reservation_qr(reservation, signature or ""):
            raise _invalid_signature()

        now = timezone.now()
        phase = sale_phase(sale, now)
        if sale.status != SaleStatus.PUBLISHED or phase not in _DELIVERABLE_PHASES:
            raise DomainError(
                "SALE_PHASE_INVALID",
                "Solo puedes validar entregas mientras la venta está activa o en conciliación.",
                status_code=status.HTTP_409_CONFLICT,
                details={"status": sale.status, "phase": phase},
            )

        if reservation.status == ReservationStatus.DELIVERED:
            raise DomainError(
                "ALREADY_DELIVERED",
                "Esta reserva ya fue entregada.",
                status_code=status.HTTP_409_CONFLICT,
                details={"delivered_at": _iso_utc(reservation.delivered_at)},
            )
        if reservation.status != ReservationStatus.CONFIRMED:
            raise DomainError(
                "RESERVATION_NOT_CONFIRMED",
                "La reserva ya no está confirmada.",
                status_code=status.HTTP_409_CONFLICT,
                details={"status": reservation.status},
            )

        reservation.status = ReservationStatus.DELIVERED
        reservation.delivered_at = now
        reservation.delivered_by = actor
        reservation.save(update_fields=["status", "delivered_at", "delivered_by", "updated_at"])

        record_audit(
            actor=actor,
            action="RESERVATION_DELIVERED",
            entity_type="Reservation",
            entity_id=reservation.id,
            metadata={"sale_id": str(sale.id), "method": method},
        )

    return reservation
