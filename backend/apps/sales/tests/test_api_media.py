import pytest

from apps.core.testing import assert_error

pytestmark = pytest.mark.django_db

URL = "/api/v1/media/upload-signature/"


def test_seller_gets_a_signature_without_the_secret(seller_client, cloudinary_config):
    response = seller_client.post(URL, {"purpose": "sales"}, format="json")

    assert response.status_code == 200, response.content
    body = response.json()
    assert set(body) == {
        "cloud_name",
        "api_key",
        "upload_url",
        "timestamp",
        "expires_at",
        "signature",
        "folder",
        "allowed_formats",
        "max_file_size_bytes",
    }
    assert body["folder"] == "utrade/sales"
    assert "secret-no-exponer" not in response.content.decode()


def test_unknown_purpose_is_a_validation_error(seller_client, cloudinary_config):
    assert_error(
        seller_client.post(URL, {"purpose": "otro"}, format="json"), 400, "VALIDATION_ERROR"
    )
    assert_error(seller_client.post(URL, {}, format="json"), 400, "VALIDATION_ERROR")


def test_non_seller_cannot_get_a_signature(logged_client, user, cloudinary_config):
    assert_error(logged_client.post(URL, {"purpose": "sales"}, format="json"), 403, "NOT_A_SELLER")


def test_missing_credentials_return_503(seller_client):
    import cloudinary

    previous = cloudinary.config()
    saved = (previous.cloud_name, previous.api_key, previous.api_secret)
    cloudinary.config(cloud_name="x", api_key="", api_secret="")
    try:
        assert_error(
            seller_client.post(URL, {"purpose": "sales"}, format="json"),
            503,
            "MEDIA_NOT_CONFIGURED",
        )
    finally:
        cloudinary.config(cloud_name=saved[0], api_key=saved[1], api_secret=saved[2])
