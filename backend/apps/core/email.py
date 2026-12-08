"""Abstracción única de correo de U-Trade.

Proveedores (settings.EMAIL_PROVIDER):
- "console" (local/test, o si falta RESEND_API_KEY): `django.core.mail.send_mail` hacia el
  EMAIL_BACKEND configurado (consola en local, locmem en tests).
- "resend" (producción): API HTTPS de Resend con `urllib.request` y timeout corto.

REGLA: toda llamada disparada desde una mutación debe registrarse con `transaction.on_commit()`.
Los envíos son best-effort: nunca propagan errores (el commit ya ocurrió) y los logs jamás
incluyen el cuerpo del correo ni códigos OTP.
"""

import json
import logging
import urllib.error
import urllib.request
from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import sentry_sdk
from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"
RESEND_TIMEOUT_SECONDS = 5

# America/Guayaquil es UTC-5 fijo (sin horario de verano). Se usa un offset fijo en lugar de
# zoneinfo para no depender de la base tzdata del sistema en la imagen Docker. Solo para el texto
# legible de los correos: la API y la base de datos siguen en UTC estricto (Regla 5).
ECUADOR_TZ = timezone(timedelta(hours=-5), "America/Guayaquil")


def format_local_datetime(value: datetime) -> str:
    """2026-11-30T20:00Z -> '30/11/2026 15:00 (hora de Ecuador)'."""
    return f"{value.astimezone(ECUADOR_TZ):%d/%m/%Y %H:%M} (hora de Ecuador)"


def _format_lines(lines: Iterable[tuple[str, int, Decimal]]) -> str:
    return "\n".join(f"  - {qty} x {name} (${price:.2f} c/u)" for name, qty, price in lines)


OTP_PURPOSE_LABELS = {
    "BUYER_EMAIL": "verificar tu correo de comprador",
    "UISEK_SELLER": "verificar tu correo institucional @uisek.edu.ec",
}


def mask_email(email: str) -> str:
    """ana.perez@example.com -> a***@example.com (para logs, sin PII completa)."""
    local, _, domain = (email or "").partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


def _provider() -> str:
    if settings.EMAIL_PROVIDER == "resend" and settings.RESEND_API_KEY:
        return "resend"
    return "console"


def _resend_from_email() -> str:
    """Usa RESEND_FROM_EMAIL solo si se configuró explícitamente; si no, DEFAULT_FROM_EMAIL."""
    override = (getattr(settings, "RESEND_FROM_EMAIL", "") or "").strip()
    return override or (settings.DEFAULT_FROM_EMAIL or "").strip()


def _extract_resend_error_detail(raw_body: bytes | None) -> str:
    """Extrae un resumen corto y seguro de la respuesta de error de Resend (nunca el payload)."""
    if not raw_body:
        return ""
    try:
        parsed = json.loads(raw_body.decode("utf-8", errors="replace"))
    except ValueError:
        return raw_body.decode("utf-8", errors="replace").strip()[:200]
    if isinstance(parsed, dict):
        name = str(parsed.get("name") or "").strip()
        message = str(parsed.get("message") or "").strip()
        detail = f"{name}: {message}" if name and message else (message or name)
        return detail[:200]
    return ""


class EmailService:
    @classmethod
    def send(cls, *, to: str, subject: str, body: str, category: str = "generic") -> bool:
        """Envía un correo de texto plano. Devuelve False ante cualquier fallo, sin propagarlo."""
        provider = _provider()
        log_extra = {"provider": provider, "category": category, "to": mask_email(to)}
        try:
            if provider == "resend":
                cls._send_via_resend(to=to, subject=subject, body=body, category=category)
            else:
                send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
        except Exception as exc:  # efecto externo best-effort
            logger.exception("Fallo al enviar correo", extra=log_extra)
            sentry_sdk.capture_exception(exc)
            return False
        logger.info("Correo enviado", extra=log_extra)
        return True

    @staticmethod
    def _send_via_resend(*, to: str, subject: str, body: str, category: str = "generic") -> None:
        from_email = _resend_from_email()
        payload = json.dumps(
            {"from": from_email, "to": [to], "subject": subject, "text": body}
        ).encode()
        request = urllib.request.Request(
            RESEND_API_URL,
            data=payload,
            method="POST",
            headers={
                "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "utrade-backend",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=RESEND_TIMEOUT_SECONDS) as response:
                if response.status >= 400:
                    raw = response.read() if hasattr(response, "read") else b""
                    logger.error(
                        "Resend rechazó el envío de correo",
                        extra={
                            "provider": "resend",
                            "category": category,
                            "to": mask_email(to),
                            "from_email": from_email,
                            "status_code": response.status,
                            "resend_error": _extract_resend_error_detail(raw),
                        },
                    )
                    raise RuntimeError(f"Resend respondió HTTP {response.status}")
                if not 200 <= response.status < 300:
                    raise RuntimeError(f"Resend respondió HTTP {response.status}")
        except urllib.error.HTTPError as exc:
            # Solo se registra el status y el mensaje del proveedor, nunca el payload ni el OTP.
            raw = exc.read() if getattr(exc, "fp", None) is not None else b""
            logger.error(
                "Resend rechazó el envío de correo",
                extra={
                    "provider": "resend",
                    "category": category,
                    "to": mask_email(to),
                    "from_email": from_email,
                    "status_code": exc.code,
                    "resend_error": _extract_resend_error_detail(raw),
                },
            )
            raise RuntimeError(f"Resend respondió HTTP {exc.code}") from None

    # --- Plantillas de dominio ----------------------------------------------------------------

    @classmethod
    def send_otp_email(cls, to_email: str, code: str, purpose: str, ttl_minutes: int) -> bool:
        action = OTP_PURPOSE_LABELS.get(purpose, "verificar tu correo")
        return cls.send(
            to=to_email,
            subject="U-Trade: tu código de verificación",
            body=(
                f"Usa este código para {action} en U-Trade:\n\n"
                f"    {code} \n\n"
                f"El código vence en {ttl_minutes} minutos. "
                "Si no solicitaste este código, ignora este correo."
            ),
            category=f"otp_{purpose.lower()}",
        )

    @classmethod
    def send_seller_application_approved(cls, to_email: str, venture_name: str) -> bool:
        return cls.send(
            to=to_email,
            subject="U-Trade: tu solicitud de vendedor fue aprobada",
            body=(
                f"¡Felicitaciones! Tu emprendimiento «{venture_name}» fue aprobado en U-Trade.\n\n"
                "Ya puedes completar tu perfil de vendedor y programar tus ventas."
            ),
            category="seller_application_approved",
        )

    @classmethod
    def send_seller_application_rejected(
        cls, to_email: str, venture_name: str, reason: str
    ) -> bool:
        return cls.send(
            to=to_email,
            subject="U-Trade: tu solicitud de vendedor no fue aprobada",
            body=(
                f"Revisamos la solicitud de tu emprendimiento «{venture_name}» y por ahora no "
                f"fue aprobada.\n\nMotivo: {reason}\n\n"
                "Puedes corregir lo indicado y enviar una nueva solicitud."
            ),
            category="seller_application_rejected",
        )

    # --- Reservas ------------------------------------------------------------------------------

    @classmethod
    def send_reservation_confirmed(
        cls,
        to_email: str,
        *,
        venture_name: str,
        sale_title: str,
        location_text: str,
        starts_at: datetime,
        ends_at: datetime,
        public_code: str,
        lines: Iterable[tuple[str, int, Decimal]],
        total: Decimal,
    ) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: reserva {public_code} confirmada",
            body=(
                f"Tu reserva en «{venture_name}» quedó confirmada.\n\n"
                f"Venta: {sale_title}\n"
                f"Lugar: {location_text}\n"
                f"Desde: {format_local_datetime(starts_at)}\n"
                f"Hasta: {format_local_datetime(ends_at)}\n"
                f"Código de reserva: {public_code}\n\n"
                f"Productos:\n{_format_lines(lines)}\n\n"
                f"Total a pagar al vendedor: ${total:.2f}\n\n"
                "El pago se realiza directamente con el vendedor al retirar tu pedido. "
                "Presenta tu código QR o el código de reserva."
            ),
            category="reservation_confirmed",
        )

    @classmethod
    def send_reservation_cancelled_by_buyer(
        cls, to_email: str, *, venture_name: str, sale_title: str, public_code: str
    ) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: cancelaste la reserva {public_code}",
            body=(
                f"Cancelaste tu reserva {public_code} de «{sale_title}» ({venture_name}).\n\n"
                "Esta cancelación no genera ninguna penalización."
            ),
            category="reservation_cancelled_by_buyer",
        )

    @classmethod
    def send_reservation_released(
        cls, to_email: str, *, venture_name: str, sale_title: str, public_code: str, reason: str
    ) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: el vendedor liberó tu reserva {public_code}",
            body=(
                f"«{venture_name}» liberó tu reserva {public_code} de «{sale_title}».\n\n"
                f"Motivo indicado por el vendedor: {reason}\n\n"
                "Esta liberación no genera ninguna penalización para ti."
            ),
            category="reservation_released",
        )

    @classmethod
    def send_reservation_cancelled_by_sale(
        cls, to_email: str, *, venture_name: str, sale_title: str, public_code: str
    ) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: la venta de tu reserva {public_code} fue cancelada",
            body=(
                f"La venta «{sale_title}» de «{venture_name}» fue cancelada, así que tu reserva "
                f"{public_code} quedó anulada.\n\n"
                "Esta cancelación no genera ninguna penalización para ti."
            ),
            category="reservation_cancelled_by_sale",
        )

    # --- Penalizaciones ------------------------------------------------------------------------

    @staticmethod
    def _suspension_line(suspended_until: datetime | None) -> str:
        if suspended_until is None:
            return "No tienes ninguna suspensión activa: puedes seguir reservando."
        return (
            "Tu cuenta tiene una suspensión de reservas activa hasta el "
            f"{format_local_datetime(suspended_until)}."
        )

    @classmethod
    def send_no_show_recorded(
        cls,
        to_email: str,
        *,
        venture_name: str,
        sale_title: str,
        public_code: str,
        sale_ends_at: datetime,
        dispute_deadline_at: datetime,
    ) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: no retiraste la reserva {public_code}",
            body=(
                f"No retiraste tu reserva {public_code} de «{sale_title}» ({venture_name}), "
                f"cuya venta terminó el {format_local_datetime(sale_ends_at)}.\n\n"
                "Se registró una ausencia (strike) en tu cuenta. Con "
                f"{settings.STRIKE_THRESHOLD} strikes vigentes en {settings.STRIKE_WINDOW_DAYS} "
                f"días tu cuenta se suspende {settings.SUSPENSION_DAYS} días para reservar.\n\n"
                "Si crees que es un error, puedes disputarlo desde la app hasta el "
                f"{format_local_datetime(dispute_deadline_at)}."
            ),
            category="no_show_recorded",
        )

    @classmethod
    def send_user_suspended(cls, to_email: str, *, starts_at: datetime, ends_at: datetime) -> bool:
        return cls.send(
            to=to_email,
            subject="U-Trade: tu cuenta fue suspendida para reservar",
            body=(
                f"Acumulaste {settings.STRIKE_THRESHOLD} ausencias vigentes, así que tu cuenta no "
                f"podrá hacer reservas desde el {format_local_datetime(starts_at)} hasta el "
                f"{format_local_datetime(ends_at)}.\n\n"
                "Puedes seguir navegando las ventas durante la suspensión."
            ),
            category="user_suspended",
        )

    @classmethod
    def send_dispute_received(cls, to_email: str, *, public_code: str) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: recibimos tu disputa de la reserva {public_code}",
            body=(
                f"Recibimos tu disputa sobre la ausencia registrada en la reserva {public_code}. "
                "Un administrador la revisará y te avisaremos por correo con la decisión."
            ),
            category="dispute_received",
        )

    @classmethod
    def send_dispute_resolved(
        cls,
        to_email: str,
        *,
        public_code: str,
        approved: bool,
        resolution_note: str,
        suspended_until: datetime | None,
    ) -> bool:
        verdict = (
            "fue aprobada: la ausencia quedó anulada"
            if approved
            else "fue rechazada: la ausencia se mantiene"
        )
        return cls.send(
            to=to_email,
            subject=f"U-Trade: resolvimos tu disputa de la reserva {public_code}",
            body=(
                f"Tu disputa sobre la reserva {public_code} {verdict}.\n\n"
                f"Nota del administrador: {resolution_note}\n\n"
                f"{cls._suspension_line(suspended_until)}"
            ),
            category="dispute_resolved",
        )

    @classmethod
    def send_strike_voided(
        cls, to_email: str, *, public_code: str, void_reason: str, suspended_until: datetime | None
    ) -> bool:
        return cls.send(
            to=to_email,
            subject=f"U-Trade: anulamos la ausencia de la reserva {public_code}",
            body=(
                f"Un administrador anuló la ausencia registrada en tu reserva {public_code}.\n\n"
                f"Motivo: {void_reason}\n\n"
                f"{cls._suspension_line(suspended_until)}"
            ),
            category="strike_voided",
        )
