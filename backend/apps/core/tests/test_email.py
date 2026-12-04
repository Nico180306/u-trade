"""EmailService: proveedor console/locmem vs. API HTTPS de Resend (sin red real)."""

import io
import json
import logging
import urllib.error
from unittest import mock

import pytest
from django.core import mail
from django.test import override_settings

from apps.core.email import RESEND_API_URL, RESEND_TIMEOUT_SECONDS, EmailService, mask_email
from apps.core.testing import last_otp_code
from config.settings.base import resolve_default_from_email

CODE = "482913"


class FakeResponse:
    def __init__(self, status: int = 200):
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_console_provider_uses_django_backend():
    assert EmailService.send_otp_email("ana@example.com", CODE, "BUYER_EMAIL", 10) is True

    assert len(mail.outbox) == 1
    message = mail.outbox[0]
    assert message.to == ["ana@example.com"]
    assert CODE in message.body
    assert CODE not in message.subject
    assert "10 minutos" in message.body


@override_settings(EMAIL_PROVIDER="resend", RESEND_API_KEY="")
def test_resend_without_api_key_falls_back_to_console():
    with mock.patch("urllib.request.urlopen") as urlopen:
        assert EmailService.send(to="ana@example.com", subject="s", body="b") is True
    urlopen.assert_not_called()
    assert len(mail.outbox) == 1


@override_settings(
    EMAIL_PROVIDER="resend", RESEND_API_KEY="re_test_key", DEFAULT_FROM_EMAIL="no-reply@utrade.app"
)
def test_resend_provider_posts_json_with_short_timeout():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse(200)) as urlopen:
        assert EmailService.send_seller_application_approved("ana@example.com", "Brownies")

    request = urlopen.call_args.args[0]
    assert urlopen.call_args.kwargs["timeout"] == RESEND_TIMEOUT_SECONDS == 5
    assert request.full_url == RESEND_API_URL
    assert request.get_method() == "POST"
    assert request.get_header("Authorization") == "Bearer re_test_key"
    assert request.get_header("Content-type") == "application/json"
    payload = json.loads(request.data)
    assert payload["from"] == "no-reply@utrade.app"
    assert payload["to"] == ["ana@example.com"]
    assert "Brownies" in payload["text"]
    assert mail.outbox == []  # no se usó el backend de Django


@override_settings(EMAIL_PROVIDER="resend", RESEND_API_KEY="re_test_key")
@pytest.mark.parametrize(
    "error",
    [
        urllib.error.HTTPError(RESEND_API_URL, 422, "Unprocessable", {}, None),
        urllib.error.URLError("timed out"),
        TimeoutError("timed out"),
    ],
)
def test_resend_failures_are_swallowed_and_never_log_the_code(caplog, error):
    caplog.set_level(logging.INFO, logger="apps.core.email")
    with (
        mock.patch("urllib.request.urlopen", side_effect=error),
        mock.patch("apps.core.email.sentry_sdk.capture_exception") as capture,
    ):
        sent = EmailService.send_otp_email("ana@example.com", CODE, "UISEK_SELLER", 10)

    assert sent is False
    capture.assert_called_once()
    assert CODE not in caplog.text
    assert "ana@example.com" not in caplog.text
    record = caplog.records[-1]
    assert record.provider == "resend"
    assert record.to == "a***@example.com"


@override_settings(EMAIL_PROVIDER="resend", RESEND_API_KEY="re_test_key")
def test_resend_non_2xx_status_is_a_failure():
    with (
        mock.patch("urllib.request.urlopen", return_value=FakeResponse(500)),
        mock.patch("apps.core.email.sentry_sdk.capture_exception"),
    ):
        assert EmailService.send(to="ana@example.com", subject="s", body="b") is False


def test_success_log_masks_recipient_and_omits_code(caplog):
    caplog.set_level(logging.INFO, logger="apps.core.email")
    EmailService.send_otp_email("ana@example.com", CODE, "BUYER_EMAIL", 10)

    assert CODE not in caplog.text
    assert caplog.records[-1].to == "a***@example.com"
    assert caplog.records[-1].category == "otp_buyer_email"


def test_rejection_email_includes_reason():
    EmailService.send_seller_application_rejected("ana@example.com", "Brownies", "Falta logo")
    assert "Falta logo" in mail.outbox[0].body


@pytest.mark.parametrize(
    "email,masked",
    [("ana@example.com", "a***@example.com"), ("", "***"), ("sin-arroba", "***")],
)
def test_mask_email(email, masked):
    assert mask_email(email) == masked


# --- Penalizaciones --------------------------------------------------------------------------


def _penalty_dt():
    from datetime import UTC, datetime

    return datetime(2026, 12, 1, 17, 0, tzinfo=UTC)  # 12:00 en Guayaquil


def test_no_show_email_includes_code_rules_and_dispute_deadline():
    EmailService.send_no_show_recorded(
        "ana@example.com",
        venture_name="Brownies",
        sale_title="Venta",
        public_code="UT-ABC234",
        sale_ends_at=_penalty_dt(),
        dispute_deadline_at=_penalty_dt(),
    )
    message = mail.outbox[-1]
    assert "UT-ABC234" in message.subject
    assert "2 strikes" in message.body and "7 días" in message.body
    assert "12:00" in message.body


def test_suspension_email_includes_local_dates():
    EmailService.send_user_suspended(
        "ana@example.com", starts_at=_penalty_dt(), ends_at=_penalty_dt()
    )
    assert "12:00" in mail.outbox[-1].body


@pytest.mark.parametrize(
    ("approved", "until", "expected"),
    [
        (True, None, "fue aprobada"),
        (False, "dt", "suspensión de reservas activa"),
    ],
)
def test_dispute_resolved_email(approved, until, expected):
    EmailService.send_dispute_resolved(
        "ana@example.com",
        public_code="UT-ABC234",
        approved=approved,
        resolution_note="Nota.",
        suspended_until=_penalty_dt() if until else None,
    )
    assert expected in mail.outbox[-1].body
    assert "Nota." in mail.outbox[-1].body


def test_dispute_received_and_strike_voided_emails():
    EmailService.send_dispute_received("ana@example.com", public_code="UT-ABC234")
    EmailService.send_strike_voided(
        "ana@example.com", public_code="UT-ABC234", void_reason="Error.", suspended_until=None
    )
    received, voided = mail.outbox[-2:]
    assert "UT-ABC234" in received.subject
    assert "Error." in voided.body and "No tienes ninguna suspensión" in voided.body


def test_resolve_default_from_email_precedence(monkeypatch):
    for var in ("EMAIL_FROM", "DEFAULT_FROM_EMAIL", "RESEND_FROM_EMAIL"):
        monkeypatch.delenv(var, raising=False)
    assert resolve_default_from_email() == "onboarding@resend.dev"

    monkeypatch.setenv("RESEND_FROM_EMAIL", "  legacy@utrade-uisek.me  ")
    assert resolve_default_from_email() == "legacy@utrade-uisek.me"

    monkeypatch.setenv("DEFAULT_FROM_EMAIL", "U-Trade <no-reply@utrade-uisek.me>")
    assert resolve_default_from_email() == "U-Trade <no-reply@utrade-uisek.me>"

    monkeypatch.setenv("EMAIL_FROM", "U-Trade <canonical@utrade-uisek.me>")
    assert resolve_default_from_email() == "U-Trade <canonical@utrade-uisek.me>"


@override_settings(
    EMAIL_PROVIDER="resend",
    RESEND_API_KEY="re_test_key",
    DEFAULT_FROM_EMAIL="U-Trade <no-reply@utrade-uisek.me>",
    RESEND_FROM_EMAIL="",
)
def test_resend_uses_default_from_email_when_optional_override_is_empty():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse(200)) as urlopen:
        assert EmailService.send_otp_email("ana@example.com", CODE, "BUYER_EMAIL", 10) is True

    payload = json.loads(urlopen.call_args.args[0].data)
    assert payload["from"] == "U-Trade <no-reply@utrade-uisek.me>"


@override_settings(
    EMAIL_PROVIDER="resend",
    RESEND_API_KEY="re_test_key",
    DEFAULT_FROM_EMAIL="U-Trade <no-reply@utrade-uisek.me>",
)
def test_resend_403_logs_status_and_error_without_exposing_otp(caplog):
    caplog.set_level(logging.INFO, logger="apps.core.email")
    error_body = io.BytesIO(
        json.dumps(
            {"name": "validation_error", "message": "Testing domain restriction"}
        ).encode()
    )
    http_403 = urllib.error.HTTPError(RESEND_API_URL, 403, "Forbidden", {}, error_body)

    with (
        mock.patch("urllib.request.urlopen", side_effect=http_403),
        mock.patch("apps.core.email.sentry_sdk.capture_exception") as capture,
    ):
        sent = EmailService.send_otp_email("ana@example.com", CODE, "BUYER_EMAIL", 10)

    assert sent is False
    capture.assert_called_once()
    assert CODE not in caplog.text
    assert "ana@example.com" not in caplog.text
    error_records = [r for r in caplog.records if getattr(r, "status_code", None) == 403]
    assert len(error_records) == 1
    assert error_records[0].from_email == "U-Trade <no-reply@utrade-uisek.me>"
    assert "Testing domain restriction" in error_records[0].resend_error


def test_otp_email_body_keeps_code_separated_from_expiration_text():
    assert EmailService.send_otp_email("ana@example.com", CODE, "BUYER_EMAIL", 10) is True

    body = mail.outbox[-1].body
    assert last_otp_code("ana@example.com") == CODE
    assert f"{CODE}El código" not in body.replace("\n", "")
    assert f"{CODE} El código vence en 10 minutos." in body.replace("\n", "")
