import hashlib
import math
import re
import time

from django.core.cache import cache
from rest_framework import status
from rest_framework.throttling import ScopedRateThrottle

from apps.core.exceptions import DomainError

CLIENT_IP_HEADER = "HTTP_X_CLIENT_IP"
UNKNOWN_CLIENT = "unknown"

_PERIOD_SECONDS = {"s": 1, "m": 60, "h": 3600, "d": 86400}
_RATE_RE = re.compile(r"^(?P<num>\d+)/(?P<mult>\d*)(?P<unit>[smhd])")


def client_ip_from_request(request) -> str:
    """IP real del cliente según X-Client-IP (inyectada por la Pages Function de Cloudflare).

    Solo es confiable porque InternalProxyMiddleware ya validó el secreto del proxy. Si la
    cabecera falta, todas esas peticiones comparten el bucket "unknown" (sin bypass).
    """
    return request.META.get(CLIENT_IP_HEADER, "").strip() or UNKNOWN_CLIENT


class ClientIPRateThrottle(ScopedRateThrottle):
    """Throttle por `throttle_scope` de la vista, identificando SIEMPRE por X-Client-IP.

    Además de las tasas DRF ("10/minute"), acepta un multiplicador de periodo ("3/15m").
    """

    def parse_rate(self, rate):
        if rate is None:
            return (None, None)
        match = _RATE_RE.match(rate)
        if match is None:
            raise ValueError(f"Tasa de throttling inválida: {rate!r}")
        multiplier = int(match["mult"] or 1)
        return int(match["num"]), multiplier * _PERIOD_SECONDS[match["unit"]]

    def get_cache_key(self, request, view):
        ident = client_ip_from_request(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


# --- Cupo de operaciones *exitosas* por IP ----------------------------------------------------
#
# A diferencia del throttle de DRF (que cuenta cada petición antes de validar), este contador
# solo suma cuando la operación se completó (p. ej. un usuario realmente creado). Ventana fija
# que arranca con el primer éxito; se guarda el inicio para poder calcular `wait_seconds`, ya
# que DatabaseCache no expone el TTL restante de una clave.
#
# Límite blando: get + set no es atómico en DatabaseCache, de modo que dos éxitos simultáneos
# pueden superar el límite en una unidad. Es aceptable para un techo anti-abuso.


def _success_cache_key(scope: str, ident: str) -> str:
    # SHA-256 de la IP: la tabla de caché nunca guarda IPs legibles.
    digest = hashlib.sha256(ident.encode("utf-8")).hexdigest()
    return f"utrade:success:{scope}:{digest}"


def _active_window(scope: str, ident: str, window_seconds: int, now: float) -> dict | None:
    entry = cache.get(_success_cache_key(scope, ident))
    if not isinstance(entry, dict):
        return None
    if now >= entry["window_start"] + window_seconds:
        return None
    return entry


def check_success_quota(
    scope: str, ident: str, *, limit: int, window_seconds: int, now: float | None = None
) -> None:
    """Lanza THROTTLED (429) si `ident` ya agotó `limit` éxitos en la ventana vigente. Solo lee."""
    now = time.time() if now is None else now
    entry = _active_window(scope, ident, window_seconds, now)
    if entry is not None and entry["count"] >= limit:
        wait = max(1, math.ceil(entry["window_start"] + window_seconds - now))
        raise DomainError(
            "THROTTLED",
            "Demasiadas solicitudes. Intenta más tarde.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            details={"wait_seconds": wait},
        )


def record_success(
    scope: str, ident: str, *, window_seconds: int, now: float | None = None
) -> None:
    """Suma un éxito para `ident`, abriendo una ventana nueva si no hay una vigente."""
    now = time.time() if now is None else now
    entry = _active_window(scope, ident, window_seconds, now)
    if entry is None:
        entry = {"count": 1, "window_start": now}
    else:
        entry = {"count": entry["count"] + 1, "window_start": entry["window_start"]}
    remaining = max(1, math.ceil(entry["window_start"] + window_seconds - now))
    cache.set(_success_cache_key(scope, ident), entry, timeout=remaining)
