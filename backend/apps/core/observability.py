"""Redacción de PII y secretos para logs de producción y eventos de Sentry (LOPDP).

- `PiiRedactionFilter`: filtro del handler `stdout` de producción. Enmascara el mensaje ya
  formateado, los campos `extra` y el texto del traceback.
- `sentry_before_send`: elimina cookies, cuerpo y headers sensibles de la petición y enmascara
  mensajes, excepciones, breadcrumbs y extras antes de enviar el evento.

Qué se enmascara:
- Correos: `ana.perez@example.com` -> `a***@example.com` (mismo formato que `mask_email`).
- Teléfonos ecuatorianos (móvil 09XXXXXXXX y fijo 0[2-7]XXXXXXX, con o sin +593 y separadores).
- Valores de claves sensibles, tanto en `extra`/dicts como en pares `clave=valor` / `clave: valor`
  dentro del texto, y credenciales `Bearer`/`Basic`.

Los códigos de error de dominio (`error_code`, o `code` con un valor como `NOT_FOUND`) se
conservan porque son necesarios para depurar; un `code` con cualquier otro valor (p. ej. un OTP
numérico) se enmascara.
"""

import logging
import re
from typing import Any

from apps.core.email import mask_email
from apps.core.log_formatters import _RESERVED

REDACTED = "[REDACTED]"
PHONE_PLACEHOLDER = "[TELÉFONO]"

# Claves sensibles si la contienen como subcadena (cubre csrftoken, sessionid, x_cron_secret...).
_SENSITIVE_SUBSTRINGS = (
    "password",
    "passwd",
    "token",
    "secret",
    "signature",
    "authorization",
    "cookie",
    "session",
    "csrf",
    "otpcode",
    "qrpayload",
)
# Claves sensibles si aparecen como segmento completo (otp_code, qr_payload, reset-code...),
# sin afectar palabras como "encode" o "category".
_SENSITIVE_SEGMENTS = frozenset({"otp", "code", "qr", "payload"})
# Claves que se conservan siempre: útiles para depurar y sin datos personales.
_ALLOWED_KEYS = frozenset({"status_code", "error_code"})
# Valor de un código de error de dominio (formato de `apps.core.exceptions.ErrorCode`).
_ERROR_CODE_VALUE = re.compile(r"[A-Z][A-Z0-9_]*")

_EMAIL_RE = re.compile(r"(?<![\w.+-])[\w.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
_PHONE_RE = re.compile(r"(?<![\w+])(?:\+?593[\s-]?|0)(?:9\d|[2-7])(?:[\s-]?\d){7}(?!\w)")
_BEARER_RE = re.compile(r"\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+")
_KEY_VALUE_RE = re.compile(
    r"(?P<key>[A-Za-z_][\w-]*)"
    r"(?P<sep>[\"']?\s*[:=]\s*[\"']?)"
    r"(?P<scheme>(?:Bearer|Basic)\s+)?"
    # Idempotente: no vuelve a capturar un valor ya enmascarado.
    r"(?P<value>(?!\[REDACTED\])[^\s\"'&,;)}\]]+)"
)
_SEGMENT_SPLIT_RE = re.compile(r"[^a-z0-9]+")


def is_sensitive_key(key: str, value: Any = None) -> bool:
    """True si el valor asociado a `key` debe enmascararse."""
    lowered = key.lower()
    if lowered in _ALLOWED_KEYS:
        return False
    if lowered == "code":
        # Un código de error de dominio (NOT_FOUND, OTP_LOCKED...) se conserva; lo demás no.
        return not (isinstance(value, str) and _ERROR_CODE_VALUE.fullmatch(value))
    if any(fragment in lowered for fragment in _SENSITIVE_SUBSTRINGS):
        return True
    return any(segment in _SENSITIVE_SEGMENTS for segment in _SEGMENT_SPLIT_RE.split(lowered))


def _redact_key_values(text: str) -> str:
    # Recorrido manual en lugar de re.sub: si un par no es sensible solo se avanza tras el
    # separador, para no saltarse pares anidados como "RuntimeError: password=...".
    parts: list[str] = []
    pos = 0
    while match := _KEY_VALUE_RE.search(text, pos):
        if is_sensitive_key(match["key"], match["value"]):
            parts.append(text[pos : match.start()])
            parts.append(f"{match['key']}{match['sep']}{REDACTED}")
            pos = match.end()
        else:
            parts.append(text[pos : match.end("sep")])
            pos = match.end("sep")
    parts.append(text[pos:])
    return "".join(parts)


def redact_text(text: str) -> str:
    """Enmascara correos, teléfonos y credenciales dentro de un texto libre."""
    if not text:
        return text
    text = _BEARER_RE.sub(lambda m: f"{m.group(1)} {REDACTED}", text)
    text = _redact_key_values(text)
    text = _EMAIL_RE.sub(lambda m: mask_email(m.group(0)), text)
    return _PHONE_RE.sub(PHONE_PLACEHOLDER, text)


def redact_value(value: Any, key: str | None = None) -> Any:
    """Enmascara recursivamente un valor; `key` es la clave bajo la que aparece (si la hay)."""
    if key is not None and is_sensitive_key(key, value):
        return REDACTED
    if value is None or isinstance(value, bool | int | float):
        return value
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, dict):
        return {k: redact_value(v, str(k)) for k, v in value.items()}
    if isinstance(value, list | tuple | set | frozenset):
        return [redact_value(item) for item in value]
    # Objetos arbitrarios (p. ej. el WSGIRequest que añade django.request): su repr incluye la
    # ruta con query string.
    return redact_text(str(value))


class PiiRedactionFilter(logging.Filter):
    """Filtro de handler: deja el registro sin PII ni secretos antes de formatearlo."""

    _exception_formatter = logging.Formatter()

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # args que no casan con el formato: se registra el mensaje crudo
            message = str(record.msg)
        record.msg = redact_text(message)
        record.args = ()

        for key, value in list(vars(record).items()):
            if key not in _RESERVED and not key.startswith("_"):
                setattr(record, key, redact_value(value, key))

        if record.exc_info and not record.exc_text:
            record.exc_text = self._exception_formatter.formatException(record.exc_info)
        if record.exc_text:
            record.exc_text = redact_text(record.exc_text)
        if record.stack_info:
            record.stack_info = redact_text(record.stack_info)
        return True


SENSITIVE_HEADERS = frozenset(
    {
        "cookie",
        "set-cookie",
        "authorization",
        "proxy-authorization",
        "x-csrftoken",
        "x-internal-proxy-secret",
        "x-cron-secret",
        "x-client-ip",
        "x-forwarded-for",
        "x-real-ip",
        "cf-connecting-ip",
    }
)
_SENSITIVE_ENV = ("REMOTE_ADDR", "HTTP_COOKIE", "HTTP_AUTHORIZATION")


def _scrub_request(request: dict) -> None:
    request.pop("cookies", None)
    request.pop("data", None)

    headers = request.get("headers")
    if isinstance(headers, dict):
        request["headers"] = {
            name: redact_value(value, name)
            for name, value in headers.items()
            if name.lower() not in SENSITIVE_HEADERS
        }
    elif isinstance(headers, list):
        request["headers"] = [
            [name, redact_value(value, name)]
            for name, value in headers
            if str(name).lower() not in SENSITIVE_HEADERS
        ]

    for field in ("query_string", "url"):
        if isinstance(request.get(field), str):
            request[field] = redact_text(request[field])

    env = request.get("env")
    if isinstance(env, dict):
        for name in _SENSITIVE_ENV:
            env.pop(name, None)


def _scrub_breadcrumbs(breadcrumbs: Any) -> None:
    values = breadcrumbs.get("values") if isinstance(breadcrumbs, dict) else breadcrumbs
    for crumb in values or []:
        if not isinstance(crumb, dict):
            continue
        if isinstance(crumb.get("message"), str):
            crumb["message"] = redact_text(crumb["message"])
        if "data" in crumb:
            crumb["data"] = redact_value(crumb["data"])


def _scrub_event(event: dict) -> dict:
    if isinstance(event.get("request"), dict):
        _scrub_request(event["request"])

    logentry = event.get("logentry")
    if isinstance(logentry, dict):
        for field in ("message", "formatted"):
            if isinstance(logentry.get(field), str):
                logentry[field] = redact_text(logentry[field])
        if "params" in logentry:
            logentry["params"] = redact_value(logentry["params"])

    if isinstance(event.get("message"), str):
        event["message"] = redact_text(event["message"])

    exception = event.get("exception")
    if isinstance(exception, dict):
        for item in exception.get("values") or []:
            if isinstance(item, dict) and isinstance(item.get("value"), str):
                item["value"] = redact_text(item["value"])

    if "breadcrumbs" in event:
        _scrub_breadcrumbs(event["breadcrumbs"])

    if isinstance(event.get("extra"), dict):
        event["extra"] = redact_value(event["extra"])

    user = event.get("user")
    if isinstance(user, dict):
        for field in ("email", "username", "ip_address"):
            user.pop(field, None)

    return event


def sentry_before_send(event: dict, hint: dict) -> dict | None:
    """`before_send` de Sentry. Si el saneamiento falla, el evento se descarta (nunca se filtra)."""
    try:
        return _scrub_event(event)
    except Exception:
        return None
