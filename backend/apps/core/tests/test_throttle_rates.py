import hashlib

import pytest
from django.core.cache import cache

from apps.core.exceptions import DomainError
from apps.core.throttling import (
    ClientIPRateThrottle,
    _success_cache_key,
    check_success_quota,
    record_success,
)


@pytest.mark.parametrize(
    "rate,expected",
    [
        ("10/minute", (10, 60)),
        ("5/hour", (5, 3600)),
        ("3/15m", (3, 900)),
        ("100/30s", (100, 30)),
        ("1/day", (1, 86400)),
        (None, (None, None)),
    ],
)
def test_parse_rate_supports_period_multiplier(rate, expected):
    assert ClientIPRateThrottle().parse_rate(rate) == expected


def test_parse_rate_rejects_garbage():
    with pytest.raises(ValueError):
        ClientIPRateThrottle().parse_rate("muchos/por-minuto")


def test_ip_rates_are_calibrated_for_campus_nat(settings):
    assert settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"] == {
        "auth": "60/minute",
        "register": "60/hour",
        "password_reset": "20/hour",
        "otp_request": "30/15m",
        "otp_verify": "60/minute",
        "media_signature": "30/hour",
    }


def test_otp_ip_ceiling_never_undercuts_per_user_limit(settings):
    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
    num, seconds = ClientIPRateThrottle().parse_rate(rates["otp_request"])
    assert seconds == 15 * 60
    assert num >= settings.OTP_MAX_SENDS_PER_15MIN


def test_register_ip_ceiling_never_undercuts_success_quota(settings):
    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
    num, seconds = ClientIPRateThrottle().parse_rate(rates["register"])
    assert seconds == settings.REGISTER_SUCCESS_WINDOW_SECONDS
    assert num > settings.REGISTER_MAX_SUCCESS_PER_IP_HOUR


# --- Cupo de operaciones exitosas por IP ------------------------------------------------------

WINDOW = 3600
T0 = 1_800_000_000.0


def _check(ident="198.51.100.7", *, limit=2, now=T0):
    check_success_quota("register", ident, limit=limit, window_seconds=WINDOW, now=now)


def _record(ident="198.51.100.7", *, now=T0):
    record_success("register", ident, window_seconds=WINDOW, now=now)


def test_success_quota_allows_until_limit_then_throttles_with_wait_seconds():
    _check()
    _record(now=T0)
    _check(now=T0 + 10)
    _record(now=T0 + 10)

    with pytest.raises(DomainError) as excinfo:
        _check(now=T0 + 600)

    err = excinfo.value
    assert err.code == "THROTTLED"
    assert err.status_code == 429
    # La ventana arrancó con el primer éxito (T0), no con el último.
    assert err.details == {"wait_seconds": WINDOW - 600}


def test_success_quota_wait_seconds_is_at_least_one():
    _record(now=T0)
    _record(now=T0)
    with pytest.raises(DomainError) as excinfo:
        _check(now=T0 + WINDOW - 0.2)
    assert excinfo.value.details == {"wait_seconds": 1}


def test_success_quota_resets_when_window_expires():
    _record(now=T0)
    _record(now=T0)
    _check(now=T0 + WINDOW)  # ventana vencida: no lanza

    _record(now=T0 + WINDOW)  # abre una ventana nueva con count=1
    _check(now=T0 + WINDOW + 1)


def test_success_quota_is_isolated_per_ip():
    _record("198.51.100.7")
    _record("198.51.100.7")
    with pytest.raises(DomainError):
        _check("198.51.100.7")
    _check("198.51.100.8")


def test_success_quota_cache_key_never_stores_plain_ip():
    _record("198.51.100.7")
    key = _success_cache_key("register", "198.51.100.7")
    assert "198.51.100.7" not in key
    assert key == "utrade:success:register:" + hashlib.sha256(b"198.51.100.7").hexdigest()
    assert cache.get(key)["count"] == 1
