"""Invariantes de endurecimiento de `config.settings.production`.

Los settings de producción se cargan SOLO en subprocesos con variables de entorno dummy (la
SECRET_KEY se genera aleatoria en cada corrida): nunca se mezclan con los settings de test del
proceso de pytest ni leen `backend/.env`.
"""

import json
import os
import secrets
import subprocess
import sys
from pathlib import Path

import pytest
from django.test import override_settings
from rest_framework.test import APIClient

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
    },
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
