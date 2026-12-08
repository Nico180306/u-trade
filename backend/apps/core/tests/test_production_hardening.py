"""Invariantes de endurecimiento de `config.settings.production`.

Los settings de producción se cargan SOLO en subprocesos con variables de entorno dummy (la
SECRET_KEY se genera aleatoria en cada corrida): nunca se mezclan con los settings de test del
proceso de pytest ni leen `backend/.env`.
"""

import json
import logging
import os
import secrets
import subprocess
import sys
from pathlib import Path

import pytest
from django.test import override_settings
from rest_framework.test import APIClient

from apps.core.log_formatters import JsonFormatter
from apps.core.observability import (
    PHONE_PLACEHOLDER,
    REDACTED,
    PiiRedactionFilter,
    sentry_before_send,
)

BACKEND_DIR = Path(__file__).resolve().parents[3]

REQUIRED_ENV = (
    "SECRET_KEY",
    "INTERNAL_PROXY_SECRET",
    "CRON_SECRET",
    "OTP_SIGNING_SECRET",
    "QR_SIGNING_SECRET",
    "RESEND_API_KEY",
)

# Variables del entorno del desarrollador/CI que no deben filtrarse al subproceso.
_SCRUBBED_ENV = (
    *REQUIRED_ENV,
    "DJANGO_SETTINGS_MODULE",
    "DATABASE_URL",
    "TEST_DATABASE_URL",
    "SENTRY_DSN",
    "ALLOWED_HOSTS",
    "CSRF_TRUSTED_ORIGINS",
)

_DUMP_SETTINGS = """
import json
import django
django.setup()
from django.conf import settings as s
from django.urls import URLPattern, URLResolver, get_resolver

def walk(patterns, prefix=""):
    for p in patterns:
        route = prefix + str(p.pattern)
        if isinstance(p, URLResolver):
            yield from walk(p.url_patterns, route)
        else:
            yield route

opts = s.SENTRY_OPTIONS
print(json.dumps({
    "DEBUG": s.DEBUG,
    "SESSION_COOKIE_HTTPONLY": s.SESSION_COOKIE_HTTPONLY,
    "SESSION_COOKIE_SECURE": s.SESSION_COOKIE_SECURE,
    "CSRF_COOKIE_SECURE": s.CSRF_COOKIE_SECURE,
    "SECURE_CONTENT_TYPE_NOSNIFF": s.SECURE_CONTENT_TYPE_NOSNIFF,
    "X_FRAME_OPTIONS": s.X_FRAME_OPTIONS,
    "SECURE_HSTS_SECONDS": s.SECURE_HSTS_SECONDS,
    "SECURE_SSL_REDIRECT": s.SECURE_SSL_REDIRECT,
    "SECURE_REDIRECT_EXEMPT": list(s.SECURE_REDIRECT_EXEMPT),
    "SECURE_PROXY_SSL_HEADER": list(s.SECURE_PROXY_SSL_HEADER),
    "SECURE_REFERRER_POLICY": s.SECURE_REFERRER_POLICY,
    "SILENCED_SYSTEM_CHECKS": list(s.SILENCED_SYSTEM_CHECKS),
    "INSTALLED_APPS": list(s.INSTALLED_APPS),
    "URL_ROUTES": list(walk(get_resolver().url_patterns)),
    "SENTRY": {
        "send_default_pii": opts["send_default_pii"],
        "max_request_body_size": opts["max_request_body_size"],
        "include_local_variables": opts["include_local_variables"],
        "before_send": f"{opts['before_send'].__module__}.{opts['before_send'].__qualname__}",
    },
    "LOG_HANDLER_FILTERS": s.LOGGING["handlers"]["stdout"].get("filters", []),
    "LOG_FILTERS": {k: v["()"] for k, v in s.LOGGING.get("filters", {}).items()},
}))
"""


def _production_env(**overrides: str | None) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in _SCRUBBED_ENV}
    env.update(
        {
            "DJANGO_SETTINGS_MODULE": "config.settings.production",
            "SECRET_KEY": secrets.token_urlsafe(64),
            "INTERNAL_PROXY_SECRET": "dummy-proxy-secret",
            "CRON_SECRET": "dummy-cron-secret",
            "OTP_SIGNING_SECRET": "dummy-otp-signing-secret",
            "QR_SIGNING_SECRET": "dummy-qr-signing-secret",
            "RESEND_API_KEY": "dummy-resend-key",
            "ALLOWED_HOSTS": "api.example.invalid",
            # Host inalcanzable: ningún test abre conexiones a la base de datos.
            "DATABASE_URL": "postgres://dummy:dummy@127.0.0.1:1/dummy",
            "PYTHONIOENCODING": "utf-8",
        }
    )
    for key, value in overrides.items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    return env


def _run(args: list[str], env: dict[str, str]) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=120,
    )


@pytest.fixture(scope="module")
def prod_settings() -> dict:
    result = _run(["-c", _DUMP_SETTINGS], _production_env())
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout.strip().splitlines()[-1])


def test_production_settings_load_with_secure_defaults(prod_settings):
    assert prod_settings["DEBUG"] is False
    assert prod_settings["SESSION_COOKIE_HTTPONLY"] is True
    assert prod_settings["SESSION_COOKIE_SECURE"] is True
    assert prod_settings["CSRF_COOKIE_SECURE"] is True
    assert prod_settings["SECURE_CONTENT_TYPE_NOSNIFF"] is True
    assert prod_settings["X_FRAME_OPTIONS"] == "DENY"


def test_production_enforces_https_and_hsts(prod_settings):
    assert prod_settings["SECURE_SSL_REDIRECT"] is True
    assert prod_settings["SECURE_HSTS_SECONDS"] > 0
    assert prod_settings["SECURE_REDIRECT_EXEMPT"] == [r"^api/v1/health/$", r"^api/health/$"]


def test_production_referrer_policy(prod_settings):
    assert prod_settings["SECURE_REFERRER_POLICY"] == "same-origin"


def test_only_justified_checks_are_silenced(prod_settings):
    # Comparación exacta: silenciar cualquier otro check exige actualizar este test y justificarlo.
    assert prod_settings["SILENCED_SYSTEM_CHECKS"] == ["security.W021"]


def test_sentry_never_sends_pii_nor_request_bodies(prod_settings):
    assert prod_settings["SENTRY"] == {
        "send_default_pii": False,
        "max_request_body_size": "never",
        "include_local_variables": False,
        "before_send": "apps.core.observability.sentry_before_send",
    }


def test_production_stdout_handler_redacts_pii(prod_settings):
    assert prod_settings["LOG_HANDLER_FILTERS"] == ["redact_pii"]
    assert prod_settings["LOG_FILTERS"] == {
        "redact_pii": "apps.core.observability.PiiRedactionFilter"
    }


def test_production_exposes_no_debug_routes_or_apps(prod_settings):
    debug_markers = ("__debug__", "silk", "admindocs", "debug")
    for route in prod_settings["URL_ROUTES"]:
        assert not any(marker in route for marker in debug_markers), route
    for app in ("debug_toolbar", "django_extensions", "silk", "django.contrib.admindocs"):
        assert app not in prod_settings["INSTALLED_APPS"]


@pytest.mark.parametrize("missing", REQUIRED_ENV)
def test_missing_required_secret_raises_improperly_configured(missing):
    env = _production_env(**{missing: None})
    result = _run(["-c", "import django; django.setup()"], env)

    assert result.returncode != 0
    assert "ImproperlyConfigured" in result.stderr
    assert missing in result.stderr
    # El error nombra la variable, nunca imprime los valores del resto de secretos.
    for name in REQUIRED_ENV:
        if name != missing:
            assert env[name] not in result.stderr


def test_check_deploy_has_no_warnings():
    result = _run(["manage.py", "check", "--deploy", "--fail-level", "WARNING"], _production_env())
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.django_db
def test_health_is_exempt_from_ssl_redirect_while_other_routes_redirect(prod_settings):
    with override_settings(
        SECURE_SSL_REDIRECT=True,
        SECURE_REDIRECT_EXEMPT=prod_settings["SECURE_REDIRECT_EXEMPT"],
        SECURE_PROXY_SSL_HEADER=tuple(prod_settings["SECURE_PROXY_SSL_HEADER"]),
    ):
        # Petición HTTP plana sin X-Forwarded-Proto, como el health check interno de Render.
        client = APIClient()
        for path in ("/api/v1/health/", "/api/health/"):
            response = client.get(path)
            assert response.status_code == 200, path

        response = client.get("/admin/")
        assert response.status_code == 301
        assert response["Location"].startswith("https://")


@pytest.mark.django_db
def test_admin_requires_login():
    response = APIClient().get("/admin/")

    assert response.status_code == 302
    assert response["Location"] == "/admin/login/?next=/admin/"


# --- Redacción de PII y secretos (apps.core.observability) ---


def _record(msg, *args, extra=None, exc_info=None):
    logger = logging.getLogger("test.redaction")
    return logger.makeRecord(
        logger.name, logging.ERROR, __file__, 1, msg, args, exc_info, extra=extra
    )


def _filtered(record):
    assert PiiRedactionFilter().filter(record) is True
    return record


def test_filter_masks_emails_and_ecuadorian_phones_in_message():
    record = _filtered(
        _record(
            "Usuario %s móvil %s fijo %s",
            "ana.perez@example.com",
            "099 123 4567",
            "+593 2 234 5678",
        )
    )

    message = record.getMessage()
    assert "ana.perez" not in message
    assert "a***@example.com" in message
    assert "4567" not in message and "5678" not in message
    assert message.count(PHONE_PLACEHOLDER) == 2
    assert record.args == ()


def test_filter_masks_credentials_in_message():
    message = _filtered(
        _record("otp=123456 password: 'S3cr3t!' Authorization: Bearer abc.def-ghi")
    ).getMessage()

    for leaked in ("123456", "S3cr3t", "abc.def-ghi"):
        assert leaked not in message
    assert "]]" not in message


def test_filter_masks_key_value_nested_after_non_sensitive_pair():
    # "Error:" es un par no sensible; el token que viene detrás no debe saltarse.
    message = _filtered(_record("Error: token=tok-xyz url=/x?otp=654321")).getMessage()

    for leaked in ("tok-xyz", "654321"):
        assert leaked not in message
    assert "]]" not in message


def test_filter_masks_sensitive_and_nested_extras_but_keeps_useful_fields():
    record = _filtered(
        _record(
            "evento",
            extra={
                "password": "S3cr3t!",
                "qr_payload": "v1:abc:def",
                "otp_code": "123456",
                "token": "tok-123",
                "profile": {
                    "email": "ana.perez@example.com",
                    "phone": "0987654321",
                    "session_id": "sess-abc",
                },
                "user_id": "u-1",
                "status_code": 500,
                "category": "otp_buyer_email",
            },
        )
    )

    for key in ("password", "qr_payload", "otp_code", "token"):
        assert getattr(record, key) == REDACTED
    assert record.profile == {
        "email": "a***@example.com",
        "phone": PHONE_PLACEHOLDER,
        "session_id": REDACTED,
    }
    assert record.user_id == "u-1"
    assert record.status_code == 500
    assert record.category == "otp_buyer_email"


def test_filter_keeps_domain_error_codes():
    record = _filtered(
        _record(
            "fallo code=NOT_FOUND error_code=OTP_LOCKED",
            extra={"error_code": "NOT_FOUND", "code": "NOT_FOUND"},
        )
    )

    assert record.error_code == "NOT_FOUND"
    assert record.code == "NOT_FOUND"
    assert record.getMessage() == "fallo code=NOT_FOUND error_code=OTP_LOCKED"


@pytest.mark.parametrize(
    "extra",
    [{"otp_code": "123456"}, {"code": "123456"}, {"code": 123456}, {"code": "abc-123"}],
)
def test_filter_masks_otp_and_non_error_codes(extra):
    (key,) = extra
    record = _filtered(_record("fallo", extra=extra))

    assert getattr(record, key) == REDACTED


def test_filter_masks_numeric_code_in_message():
    message = _filtered(_record("code=123456 y code=NOT_FOUND")).getMessage()

    assert message == f"code={REDACTED} y code=NOT_FOUND"


def test_filter_masks_exception_text():
    try:
        raise ValueError("Key (email)=(ana.perez@example.com) already exists, tel 0991234567")
    except ValueError:
        record = _filtered(_record("Excepción no controlada", exc_info=sys.exc_info()))

    assert "ana.perez@example.com" not in record.exc_text
    assert "0991234567" not in record.exc_text
    assert "a***@example.com" in record.exc_text


def test_json_formatter_output_contains_no_pii_after_filter():
    try:
        raise RuntimeError("password=S3cr3t! para ana.perez@example.com")
    except RuntimeError:
        record = _record(
            "Correo a %s",
            "ana.perez@example.com",
            extra={"otp_code": "123456", "user_id": "u-1"},
            exc_info=sys.exc_info(),
        )

    output = JsonFormatter().format(_filtered(record))
    payload = json.loads(output)

    for leaked in ("ana.perez@example.com", "S3cr3t", "123456"):
        assert leaked not in output
    assert payload["message"] == "Correo a a***@example.com"
    assert payload["otp_code"] == REDACTED
    assert payload["user_id"] == "u-1"
    assert "RuntimeError" in payload["exception"]


def test_sentry_before_send_strips_cookies_headers_and_masks_text():
    event = {
        "request": {
            "url": "https://api.example.invalid/api/v1/auth/otp/verify/",
            "query_string": "email=ana.perez@example.com&otp=123456",
            "cookies": {"sessionid": "sess-abc", "csrftoken": "csrf-abc"},
            "data": {"code": "123456"},
            "headers": {
                "Cookie": "sessionid=sess-abc",
                "Authorization": "Bearer abc",
                "X-CSRFToken": "csrf-abc",
                "X-Internal-Proxy-Secret": "proxy-secret",
                "X-Cron-Secret": "cron-secret",
                "X-Client-IP": "200.1.2.3",
                "X-Forwarded-For": "200.1.2.3",
                "User-Agent": "Mozilla/5.0",
            },
            "env": {"REMOTE_ADDR": "200.1.2.3", "SERVER_NAME": "api"},
        },
        "logentry": {"message": "Correo a %s", "params": ["ana.perez@example.com"]},
        "exception": {"values": [{"type": "ValueError", "value": "tel 0991234567"}]},
        "breadcrumbs": {"values": [{"message": "otp=123456", "data": {"password": "S3cr3t!"}}]},
        "extra": {"token": "tok-123", "user_id": "u-1"},
        "user": {"id": "u-1", "email": "ana.perez@example.com", "ip_address": "200.1.2.3"},
    }

    scrubbed = sentry_before_send(event, {})
    output = json.dumps(scrubbed)

    request = scrubbed["request"]
    assert "cookies" not in request
    assert "data" not in request
    assert request["headers"] == {"User-Agent": "Mozilla/5.0"}
    assert "REMOTE_ADDR" not in request["env"]
    assert scrubbed["user"] == {"id": "u-1"}
    assert scrubbed["extra"] == {"token": REDACTED, "user_id": "u-1"}
    for leaked in (
        "ana.perez@example.com",
        "123456",
        "sess-abc",
        "csrf-abc",
        "proxy-secret",
        "cron-secret",
        "200.1.2.3",
        "0991234567",
        "S3cr3t",
        "tok-123",
    ):
        assert leaked not in output, leaked


def test_sentry_before_send_drops_event_if_scrubbing_fails(monkeypatch):
    def boom(event):
        raise RuntimeError("scrub failed")

    monkeypatch.setattr("apps.core.observability._scrub_event", boom)

    assert sentry_before_send({"message": "x"}, {}) is None
