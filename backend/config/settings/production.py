"""Producción (Cloud Run / Render Free) contra Neon PostgreSQL 16 vía pooler (PgBouncer)."""

import os

import dj_database_url
import sentry_sdk
from django.core.exceptions import ImproperlyConfigured
from sentry_sdk.integrations.django import DjangoIntegration

from apps.core.observability import sentry_before_send

from .base import *  # noqa: F403
from .base import env_list

DEBUG = False

_REQUIRED_ENV = (
    "SECRET_KEY",
    "INTERNAL_PROXY_SECRET",
    "CRON_SECRET",
    "OTP_SIGNING_SECRET",
    "QR_SIGNING_SECRET",
    "RESEND_API_KEY",
)
for _required in _REQUIRED_ENV:
    if not os.getenv(_required):
        raise ImproperlyConfigured(f"Falta la variable de entorno obligatoria {_required}.")

SECRET_KEY = os.environ["SECRET_KEY"]
INTERNAL_PROXY_SECRET = os.environ["INTERNAL_PROXY_SECRET"]
CRON_SECRET = os.environ["CRON_SECRET"]
OTP_SIGNING_SECRET = os.environ["OTP_SIGNING_SECRET"]
QR_SIGNING_SECRET = os.environ["QR_SIGNING_SECRET"]
RESEND_API_KEY = os.environ["RESEND_API_KEY"]

ALLOWED_HOSTS = env_list("ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")

SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_SECURE = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# Todo el tráfico público llega por HTTPS (Pages Function -> *.onrender.com con
# X-Forwarded-Proto: https). El health check interno de Render (Health Check Path del dashboard:
# /api/v1/health/) entra por HTTP sin X-Forwarded-Proto y no debe recibir un 301; se exime también
# el alias /api/health/. Ambos son GET de solo lectura sin datos sensibles.
SECURE_SSL_REDIRECT = True
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/$", r"^api/health/$"]

# HSTS de 1 año: Render ya sirve *.onrender.com exclusivamente por HTTPS, y los navegadores solo
# visitan el host del backend directamente en /admin/ (la API pasa por la Pages Function).
# includeSubDomains es inocuo: el host del servicio no tiene subdominios propios.
SECURE_HSTS_SECONDS = 31_536_000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = False

# security.W021 (HSTS preload): el backend vive bajo onrender.com, que está en la Public Suffix
# List; solo el dueño de un dominio registrable puede inscribirlo en la lista de preload, así que
# la advertencia no aplica. No se silencia ningún otro check.
SILENCED_SYSTEM_CHECKS = ["security.W021"]

# Neon pooler (PgBouncer en modo transacción).
_database_url = os.getenv("DATABASE_URL")
if _database_url:
    DATABASES = {
        "default": dj_database_url.parse(_database_url, conn_max_age=0, ssl_require=True),
    }
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True

# WhiteNoise sirve los estáticos de /admin/.
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

# Correo vía API HTTPS de Resend (apps.core.email, urllib estándar, timeout 5 s).
EMAIL_PROVIDER = os.getenv("EMAIL_PROVIDER", "resend").strip().lower()

# Logs estructurados JSON a stdout, con redacción de PII/secretos (LOPDP) en mensaje, extra y
# traceback antes de formatear.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"redact_pii": {"()": "apps.core.observability.PiiRedactionFilter"}},
    "formatters": {"json": {"()": "apps.core.log_formatters.JsonFormatter"}},
    "handlers": {
        "stdout": {
            "class": "logging.StreamHandler",
            "formatter": "json",
            "filters": ["redact_pii"],
        }
    },
    "root": {"handlers": ["stdout"], "level": os.getenv("LOG_LEVEL", "INFO")},
}

SENTRY_DSN = os.getenv("SENTRY_DSN", "")
# Se construye siempre (aunque no haya DSN) para poder verificarlo en tests.
SENTRY_OPTIONS = {
    "environment": os.getenv("SENTRY_ENVIRONMENT", "production"),
    "traces_sample_rate": 0.0,
    "send_default_pii": False,
    # Sin variables locales en los frames: evita que códigos OTP o cuerpos de correo
    # lleguen a Sentry dentro de un traceback.
    "include_local_variables": False,
    # Nunca adjuntar el cuerpo de la petición: puede llevar contraseñas o códigos OTP.
    "max_request_body_size": "never",
    # Quita cookies y headers sensibles y enmascara mensajes, excepciones y breadcrumbs.
    "before_send": sentry_before_send,
}
if SENTRY_DSN:
    sentry_sdk.init(dsn=SENTRY_DSN, integrations=[DjangoIntegration()], **SENTRY_OPTIONS)
