"""OTP detrás del NAT del campus con las tasas reales (sin `relaxed_otp_throttle`).

El techo por IP (otp_request) no debe bloquear a estudiantes distintos que comparten IP,
mientras el límite estricto por (user, purpose) de services sigue intacto. PostgreSQL 16 real.
"""

import pytest

from apps.accounts.models import User
from apps.core.testing import USER_PASSWORD, assert_error, bootstrap_csrf, login, make_client

pytestmark = pytest.mark.django_db

REQUEST = "/api/v1/auth/email-otp/request/"
CAMPUS_IP = "192.0.2.90"


def logged_client_for(email: str):
    client = bootstrap_csrf(make_client(client_ip=CAMPUS_IP))
    assert login(client, email=email, password=USER_PASSWORD).status_code == 200
    return client


def test_distinct_users_behind_same_ip_are_not_blocked_at_fourth_global_request(settings):
    per_user = settings.OTP_MAX_SENDS_PER_15MIN
    users = [
        User.objects.create_user(email=f"nat{i}@example.com", password=USER_PASSWORD)
        for i in range(per_user + 3)
    ]

    for u in users:  # el 4.º, 5.º... envío global desde la misma IP sigue pasando
        response = logged_client_for(u.email).post(REQUEST)
        assert response.status_code == 200, response.content


def test_single_user_behind_same_ip_is_still_rate_limited_per_user(settings):
    User.objects.create_user(email="solo@example.com", password=USER_PASSWORD)
    client = logged_client_for("solo@example.com")

    for _ in range(settings.OTP_MAX_SENDS_PER_15MIN):
        assert client.post(REQUEST).status_code == 200

    body = assert_error(client.post(REQUEST), 429, "OTP_RATE_LIMITED")
    assert body["details"]["retry_after_seconds"] > 0
