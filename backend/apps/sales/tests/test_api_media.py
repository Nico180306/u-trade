import pytest

from apps.core.testing import assert_error
from apps.core.throttling import ClientIPRateThrottle

pytestmark = pytest.mark.django_db

URL = "/api/v1/media/upload-signature/"


UPLOAD_PARAM_KEYS = {"api_key", "timestamp", "signature", "folder", "allowed_formats"}
SIGNED_KEYS = ("folder", "allowed_formats", "timestamp")


def _signature(seller_client, purpose="sales"):
    response = seller_client.post(URL, {"purpose": purpose}, format="json")
    assert response.status_code == 200, response.content
    return response


def test_response_separates_signed_upload_params(seller_client, cloudinary_config):
    body = _signature(seller_client).json()

    assert set(body) == {"upload_url", "cloud_name", "max_file_size_bytes", "upload_params"}
    assert body["upload_url"] == "https://api.cloudinary.com/v1_1/utrade-test/image/upload"
    assert body["cloud_name"] == "utrade-test"
    assert body["max_file_size_bytes"] == 3 * 1024 * 1024
    # Exactamente lo que se copia al FormData: ni una clave más.
    assert set(body["upload_params"]) == UPLOAD_PARAM_KEYS
    assert body["upload_params"]["folder"] == "utrade/sales"


def test_response_no_longer_has_expires_at(seller_client, cloudinary_config):
    body = _signature(seller_client).json()

    assert "expires_at" not in body
    assert "expires_at" not in body["upload_params"]


def test_signature_matches_the_returned_upload_params(seller_client, cloudinary_config):
    from cloudinary.utils import api_sign_request

    params = _signature(seller_client, purpose="logos").json()["upload_params"]

    signed = {key: params[key] for key in SIGNED_KEYS}
    assert params["signature"] == api_sign_request(signed, "secret-no-exponer")
    assert params["folder"] == "utrade/logos"


def test_allowed_formats_is_the_exact_string(seller_client, cloudinary_config):
    params = _signature(seller_client).json()["upload_params"]

    assert params["allowed_formats"] == "jpg,png,webp"


def test_api_secret_never_appears_in_the_response(seller_client, cloudinary_config):
    response = _signature(seller_client)

    assert "secret-no-exponer" not in response.content.decode()
    assert "api_secret" not in response.content.decode()


def test_unknown_purpose_is_a_validation_error(seller_client, cloudinary_config):
    assert_error(
        seller_client.post(URL, {"purpose": "otro"}, format="json"), 400, "VALIDATION_ERROR"
    )
    assert_error(seller_client.post(URL, {}, format="json"), 400, "VALIDATION_ERROR")


def test_non_seller_cannot_get_a_signature(logged_client, user, cloudinary_config):
    assert_error(logged_client.post(URL, {"purpose": "sales"}, format="json"), 403, "NOT_A_SELLER")
    assert_error(logged_client.post(URL, {"purpose": "logos"}, format="json"), 403, "NOT_A_SELLER")


def test_authenticated_buyer_can_get_avatar_signature(logged_client, user, cloudinary_config):
    from cloudinary.utils import api_sign_request

    response = logged_client.post(URL, {"purpose": "avatars"}, format="json")
    assert response.status_code == 200, response.content
    body = response.json()

    assert set(body) == {"upload_url", "cloud_name", "max_file_size_bytes", "upload_params"}
    assert body["max_file_size_bytes"] == 1 * 1024 * 1024
    params = body["upload_params"]
    assert set(params) == UPLOAD_PARAM_KEYS
    assert params["folder"] == "utrade/avatars"
    assert params["allowed_formats"] == "jpg,png,webp"
    signed = {key: params[key] for key in SIGNED_KEYS}
    assert params["signature"] == api_sign_request(signed, "secret-no-exponer")


def test_anonymous_user_cannot_get_avatar_signature(csrf_client, cloudinary_config):
    assert_error(
        csrf_client.post(URL, {"purpose": "avatars"}, format="json"),
        403,
        "NOT_AUTHENTICATED",
    )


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


# --- Límite por X-Client-IP --------------------------------------------------------------------


@pytest.fixture
def media_signature_limit_2(monkeypatch):
    # DRF lee THROTTLE_RATES una sola vez al importar la clase: override_settings no lo cambia.
    monkeypatch.setitem(ClientIPRateThrottle.THROTTLE_RATES, "media_signature", "2/minute")


def test_signature_is_throttled_per_client_ip(
    media_signature_limit_2, seller_client, cloudinary_config
):
    seller_client.defaults["HTTP_X_CLIENT_IP"] = "198.51.100.20"
    for _ in range(2):
        _signature(seller_client)

    response = seller_client.post(URL, {"purpose": "sales"}, format="json")

    body = assert_error(response, 429, "THROTTLED")
    assert set(body) == {"code", "message", "details"}
    assert body["details"]["wait_seconds"] > 0


def test_another_client_ip_keeps_its_own_quota(
    media_signature_limit_2, seller_client, cloudinary_config
):
    seller_client.defaults["HTTP_X_CLIENT_IP"] = "198.51.100.20"
    for _ in range(2):
        _signature(seller_client)
    assert_error(seller_client.post(URL, {"purpose": "sales"}, format="json"), 429, "THROTTLED")

    seller_client.defaults["HTTP_X_CLIENT_IP"] = "198.51.100.21"
    _signature(seller_client)
