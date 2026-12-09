import cloudinary
import pytest

from apps.core.exceptions import DomainError
from apps.sales import media

GOOD_URL = "https://res.cloudinary.com/utrade-test/image/upload/v123/utrade/sales/foto.jpg"
GOOD_ID = "utrade/sales/foto"


def _rejects(url, public_id):
    with pytest.raises(DomainError) as exc:
        media.validate_cloudinary_asset(url, public_id)
    assert exc.value.code == "INVALID_MEDIA_ASSET"


# --- validate_cloudinary_asset ---------------------------------------------------------------


def test_both_empty_is_allowed():
    media.validate_cloudinary_asset("", "")  # sin cloud configurado también pasa


def test_our_cloud_and_folder_is_accepted(cloudinary_config):
    media.validate_cloudinary_asset(GOOD_URL, GOOD_ID)
    media.validate_cloudinary_asset(
        "https://res.cloudinary.com/utrade-test/image/upload/utrade/logos/mi-logo_1.png",
        "utrade/logos/mi-logo_1",
    )


@pytest.mark.parametrize(
    ("url", "public_id"),
    [
        (GOOD_URL, ""),
        ("", GOOD_ID),
    ],
    ids=["solo_url", "solo_public_id"],
)
def test_only_one_of_the_two_fields_is_rejected(cloudinary_config, url, public_id):
    _rejects(url, public_id)


@pytest.mark.parametrize(
    "url",
    [
        "http://res.cloudinary.com/utrade-test/image/upload/utrade/sales/foto.jpg",
        "https://res.cloudinary.com/otro-cloud/image/upload/utrade/sales/foto.jpg",
        "https://evil.example/utrade-test/image/upload/utrade/sales/foto.jpg",
        "https://res.cloudinary.com.evil.example/utrade-test/image/upload/utrade/sales/foto.jpg",
        "https://res.cloudinary.com@evil.example/utrade-test/image/upload/utrade/sales/foto.jpg",
        "https://user:pass@res.cloudinary.com/utrade-test/image/upload/utrade/sales/foto.jpg",
        "https://res.cloudinary.com:8443/utrade-test/image/upload/utrade/sales/foto.jpg",
        "https://res.cloudinary.com/utrade-test/../otro/utrade/sales/foto.jpg",
        "https://res.cloudinary.com/utrade-test-extra/image/upload/utrade/sales/foto.jpg",
        "https://res.cloudinary.com/utrade-test/image/upload/utrade/sales/otra.jpg",
        "ftp://res.cloudinary.com/utrade-test/image/upload/utrade/sales/foto.jpg",
        "javascript:alert(1)",
    ],
)
def test_malicious_or_foreign_urls_are_rejected(cloudinary_config, url):
    _rejects(url, GOOD_ID)


@pytest.mark.parametrize(
    "public_id",
    [
        "otra/carpeta/foto",
        "utrade",
        "utrade/",
        "utrade/../secreto",
        "utrade/sales/../foto",
        "utrade/sales/foto con espacio",
        "utrade/sales/foto.jpg",
        "/utrade/sales/foto",
        "UTRADE/sales/foto",
        "utrade/sales/%2e%2e/foto",
    ],
)
def test_bad_public_ids_are_rejected(cloudinary_config, public_id):
    _rejects(GOOD_URL, public_id)


def test_validation_fails_closed_when_cloudinary_is_not_configured():
    previous = cloudinary.config().cloud_name
    cloudinary.config(cloud_name="")
    try:
        with pytest.raises(DomainError) as exc:
            media.validate_cloudinary_asset(GOOD_URL, GOOD_ID)
        assert exc.value.code == "MEDIA_NOT_CONFIGURED"
    finally:
        cloudinary.config(cloud_name=previous)


# --- generate_cloudinary_upload_signature ----------------------------------------------------


def test_signature_is_valid_and_never_exposes_the_secret(cloudinary_config, seller_profile):
    from cloudinary.utils import api_sign_request

    data = media.generate_cloudinary_upload_signature(seller_profile.user, purpose="sales")
    params = data["upload_params"]

    expected = api_sign_request(
        {
            "allowed_formats": "jpg,png,webp",
            "folder": "utrade/sales",
            "timestamp": params["timestamp"],
        },
        "secret-no-exponer",
    )
    assert params["signature"] == expected
    assert params["folder"] == "utrade/sales"
    assert params["allowed_formats"] == "jpg,png,webp"
    assert params["api_key"] == "123456789"
    assert data["max_file_size_bytes"] == 3145728
    assert data["cloud_name"] == "utrade-test"
    assert data["upload_url"] == "https://api.cloudinary.com/v1_1/utrade-test/image/upload"
    assert "expires_at" not in data
    assert "secret-no-exponer" not in repr(data)
    assert "api_secret" not in data and "api_secret" not in params


def test_logos_purpose_uses_the_logos_folder(cloudinary_config, seller_profile):
    data = media.generate_cloudinary_upload_signature(seller_profile.user, purpose="logos")
    assert data["upload_params"]["folder"] == "utrade/logos"
    assert data["max_file_size_bytes"] == 3 * 1024 * 1024


def test_avatars_purpose_uses_avatars_folder_and_1mb_limit_for_any_user(cloudinary_config, user):
    from cloudinary.utils import api_sign_request

    data = media.generate_cloudinary_upload_signature(user, purpose="avatars")
    params = data["upload_params"]

    expected = api_sign_request(
        {
            "allowed_formats": "jpg,png,webp",
            "folder": "utrade/avatars",
            "timestamp": params["timestamp"],
        },
        "secret-no-exponer",
    )
    assert params["signature"] == expected
    assert params["folder"] == "utrade/avatars"
    assert params["allowed_formats"] == "jpg,png,webp"
    assert data["max_file_size_bytes"] == 1 * 1024 * 1024


def test_validate_cloudinary_asset_enforces_expected_folder(cloudinary_config):
    avatar_url = "https://res.cloudinary.com/utrade-test/image/upload/v1/utrade/avatars/pic.webp"
    media.validate_cloudinary_asset(
        avatar_url,
        "utrade/avatars/pic",
        expected_folder="utrade/avatars",
    )

    with pytest.raises(DomainError) as exc:
        media.validate_cloudinary_asset(GOOD_URL, GOOD_ID, expected_folder="utrade/avatars")
    assert exc.value.code == "INVALID_MEDIA_ASSET"


def test_destroy_cloudinary_asset_calls_uploader_and_swallows_errors(
    cloudinary_config, monkeypatch, caplog
):
    calls: list[tuple[str, bool]] = []

    def fake_destroy(public_id, *, invalidate=False):
        calls.append((public_id, invalidate))
        return {"result": "ok"}

    monkeypatch.setattr("cloudinary.uploader.destroy", fake_destroy)
    assert media.destroy_cloudinary_asset("utrade/avatars/old_pic") is True
    assert calls == [("utrade/avatars/old_pic", True)]

    def failing_destroy(public_id, *, invalidate=False):
        raise RuntimeError("cloudinary timeout")

    monkeypatch.setattr("cloudinary.uploader.destroy", failing_destroy)
    with caplog.at_level("ERROR"):
        assert media.destroy_cloudinary_asset("utrade/avatars/old_pic") is False
    assert any("Error al destruir asset en Cloudinary" in rec.message for rec in caplog.records)


def test_signature_requires_an_active_seller(cloudinary_config, user):
    with pytest.raises(DomainError) as exc:
        media.generate_cloudinary_upload_signature(user, purpose="sales")
    assert exc.value.code == "NOT_A_SELLER"
    assert exc.value.status_code == 403

    with pytest.raises(DomainError) as exc_logos:
        media.generate_cloudinary_upload_signature(user, purpose="logos")
    assert exc_logos.value.code == "NOT_A_SELLER"
    assert exc_logos.value.status_code == 403


def test_signature_rejects_unknown_purpose(cloudinary_config, seller_profile):
    with pytest.raises(DomainError) as exc:
        media.generate_cloudinary_upload_signature(seller_profile.user, purpose="../etc")
    assert exc.value.code == "VALIDATION_ERROR"


def test_signature_fails_closed_without_credentials(seller_profile):
    previous = cloudinary.config()
    saved = (previous.cloud_name, previous.api_key, previous.api_secret)
    cloudinary.config(cloud_name="x", api_key="", api_secret="")
    try:
        with pytest.raises(DomainError) as exc:
            media.generate_cloudinary_upload_signature(seller_profile.user, purpose="sales")
        assert exc.value.code == "MEDIA_NOT_CONFIGURED"
    finally:
        cloudinary.config(cloud_name=saved[0], api_key=saved[1], api_secret=saved[2])
