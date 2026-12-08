"""Cupo estricto de registros *creados* por IP real (X-Client-IP) para el NAT del campus.

Los 400 no consumen cupo; solo un usuario realmente commiteado suma (transaction.on_commit).
PostgreSQL 16 real.
"""

import pytest
from django.db import transaction
from django.test import override_settings

from apps.accounts import services
from apps.accounts.models import User
from apps.core.testing import USER_PASSWORD, assert_error, bootstrap_csrf, make_client

pytestmark = pytest.mark.django_db

REGISTER = "/api/v1/auth/register/"
CAMPUS_IP = "192.0.2.80"  # IP pública compartida por el NAT de la Wi-Fi UISEK
OTHER_IP = "192.0.2.81"


def payload(n: int, **overrides) -> dict:
    data = {
        "email": f"estudiante{n}@example.com",
        "password": USER_PASSWORD,
        "full_name": f"Estudiante {n}",
        "phone_number": "0988888888",
        "accept_terms": True,
        "accept_privacy": True,
    }
    data.update(overrides)
    return data


@pytest.fixture
def register(django_capture_on_commit_callbacks):
    """POST /register/ con un cliente nuevo (cada registro abre su propia sesión), ejecutando
    los callbacks on_commit como lo haría un commit real."""

    def _register(data: dict, ip: str | None = CAMPUS_IP):
        client = bootstrap_csrf(make_client(client_ip=ip))
        with django_capture_on_commit_callbacks(execute=True):
            return client.post(REGISTER, data, format="json")

    return _register


INVALID_PAYLOADS = [
    {"password": "12345678"},  # numérica
    {"password": "password"},  # común
    {"password": "abc"},  # demasiado corta
    {"accept_terms": False},  # consentimiento faltante
    {"email": "no-es-un-correo"},  # formato inválido
]


@override_settings(REGISTER_MAX_SUCCESS_PER_IP_HOUR=1)
def test_many_400s_from_same_ip_do_not_consume_success_quota(register):
    for i in range(25):
        response = register(payload(i, **INVALID_PAYLOADS[i % len(INVALID_PAYLOADS)]))
        assert response.status_code == 400, response.content

    assert not User.objects.exists()
    # Con cupo 1, el primer registro válido tras 25 errores sigue pasando.
    assert register(payload(100)).status_code == 201


def test_25_weak_passwords_then_valid_register_with_default_limits(register, settings):
    assert settings.REGISTER_MAX_SUCCESS_PER_IP_HOUR < 25
    for i in range(25):
        response = register(payload(i, password="12345678"))
        assert_error(response, 400, "VALIDATION_ERROR")

    assert register(payload(100)).status_code == 201


@override_settings(REGISTER_MAX_SUCCESS_PER_IP_HOUR=3)
def test_exceeding_successful_registers_per_ip_returns_429_throttled(register):
    for i in range(3):
        assert register(payload(i)).status_code == 201

    body = assert_error(register(payload(3)), 429, "THROTTLED")

    assert 0 < body["details"]["wait_seconds"] <= 3600
    assert not User.objects.filter(email="estudiante3@example.com").exists()
    assert User.objects.count() == 3
    # Otra IP no comparte el cupo.
    assert register(payload(4), ip=OTHER_IP).status_code == 201


@override_settings(REGISTER_MAX_SUCCESS_PER_IP_HOUR=1)
def test_requests_without_client_ip_share_the_unknown_bucket(register):
    assert register(payload(0), ip=None).status_code == 201
    assert_error(register(payload(1), ip=None), 429, "THROTTLED")
    assert register(payload(2), ip=CAMPUS_IP).status_code == 201


@override_settings(REGISTER_MAX_SUCCESS_PER_IP_HOUR=1)
def test_rolled_back_register_does_not_consume_quota(register, django_capture_on_commit_callbacks):
    class Boom(Exception):
        pass

    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        with pytest.raises(Boom), transaction.atomic():
            services.register_user(
                email="rollback@example.com",
                password=USER_PASSWORD,
                full_name="Usuario Rollback",
                accept_terms=True,
                accept_privacy=True,
                client_ip=CAMPUS_IP,
            )
            raise Boom

    assert callbacks == []  # el contador nunca se programó tras el rollback
    assert not User.objects.filter(email="rollback@example.com").exists()
    assert register(payload(0)).status_code == 201
