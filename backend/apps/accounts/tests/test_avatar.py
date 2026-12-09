import pytest

from apps.core.testing import assert_error

pytestmark = pytest.mark.django_db

ME = "/api/v1/auth/me/"
AVATAR_URL_1 = "https://res.cloudinary.com/utrade-test/image/upload/v100/utrade/avatars/pic_1.webp"
AVATAR_ID_1 = "utrade/avatars/pic_1"
AVATAR_URL_2 = "https://res.cloudinary.com/utrade-test/image/upload/v200/utrade/avatars/pic_2.webp"
AVATAR_ID_2 = "utrade/avatars/pic_2"


def test_patch_me_saves_avatar_and_exposes_only_avatar_url(
    logged_client, user, cloudinary_config, django_capture_on_commit_callbacks, monkeypatch
):
    destroyed: list[str] = []
    monkeypatch.setattr(
        "cloudinary.uploader.destroy",
        lambda public_id, **kwargs: destroyed.append(public_id) or {"result": "ok"},
    )

    with django_capture_on_commit_callbacks(execute=True):
        response = logged_client.patch(
            ME,
            {"avatar_url": AVATAR_URL_1, "avatar_public_id": AVATAR_ID_1},
            format="json",
        )

    assert response.status_code == 200, response.content
    body = response.json()
    assert body["avatar_url"] == AVATAR_URL_1
    assert "avatar_public_id" not in body
    user.refresh_from_db()
    assert user.avatar_url == AVATAR_URL_1
    assert user.avatar_public_id == AVATAR_ID_1
    assert destroyed == []


def test_patch_me_replaces_avatar_and_destroys_previous_in_cloudinary(
    logged_client, user, cloudinary_config, django_capture_on_commit_callbacks, monkeypatch
):
    destroyed: list[tuple[str, bool]] = []

    def fake_destroy(public_id, *, invalidate=False):
        destroyed.append((public_id, invalidate))
        return {"result": "ok"}

    monkeypatch.setattr("cloudinary.uploader.destroy", fake_destroy)
    user.avatar_url = AVATAR_URL_1
    user.avatar_public_id = AVATAR_ID_1
    user.save(update_fields=["avatar_url", "avatar_public_id"])

    with django_capture_on_commit_callbacks(execute=True):
        response = logged_client.patch(
            ME,
            {"avatar_url": AVATAR_URL_2, "avatar_public_id": AVATAR_ID_2},
            format="json",
        )

    assert response.status_code == 200, response.content
    assert response.json()["avatar_url"] == AVATAR_URL_2
    user.refresh_from_db()
    assert user.avatar_url == AVATAR_URL_2
    assert user.avatar_public_id == AVATAR_ID_2
    assert destroyed == [(AVATAR_ID_1, True)]


@pytest.mark.parametrize(
    "payload",
    [
        {"avatar_url": "", "avatar_public_id": ""},
        {"avatar_url": None, "avatar_public_id": None},
    ],
    ids=["empty_strings", "null_values"],
)
def test_patch_me_clears_avatar_and_destroys_previous(
    logged_client,
    user,
    cloudinary_config,
    django_capture_on_commit_callbacks,
    monkeypatch,
    payload,
):
    destroyed: list[tuple[str, bool]] = []

    def fake_destroy(public_id, *, invalidate=False):
        destroyed.append((public_id, invalidate))
        return {"result": "ok"}

    monkeypatch.setattr("cloudinary.uploader.destroy", fake_destroy)
    user.avatar_url = AVATAR_URL_1
    user.avatar_public_id = AVATAR_ID_1
    user.save(update_fields=["avatar_url", "avatar_public_id"])

    with django_capture_on_commit_callbacks(execute=True):
        response = logged_client.patch(ME, payload, format="json")

    assert response.status_code == 200, response.content
    assert response.json()["avatar_url"] == ""
    user.refresh_from_db()
    assert user.avatar_url == ""
    assert user.avatar_public_id == ""
    assert destroyed == [(AVATAR_ID_1, True)]


def test_patch_me_survives_cloudinary_destroy_error(
    logged_client, user, cloudinary_config, django_capture_on_commit_callbacks, monkeypatch, caplog
):
    def failing_destroy(public_id, *, invalidate=False):
        raise RuntimeError("transient network error")

    monkeypatch.setattr("cloudinary.uploader.destroy", failing_destroy)
    user.avatar_url = AVATAR_URL_1
    user.avatar_public_id = AVATAR_ID_1
    user.save(update_fields=["avatar_url", "avatar_public_id"])

    with (
        caplog.at_level("ERROR"),
        django_capture_on_commit_callbacks(execute=True),
    ):
        response = logged_client.patch(
            ME,
            {"avatar_url": AVATAR_URL_2, "avatar_public_id": AVATAR_ID_2},
            format="json",
        )

    assert response.status_code == 200, response.content
    user.refresh_from_db()
    assert user.avatar_url == AVATAR_URL_2
    assert user.avatar_public_id == AVATAR_ID_2
    assert any("Error al destruir asset en Cloudinary" in rec.message for rec in caplog.records)


@pytest.mark.parametrize(
    "payload",
    [
        {"avatar_url": "https://evil.example/avatar.webp", "avatar_public_id": AVATAR_ID_1},
        {
            "avatar_url": "https://res.cloudinary.com/other-cloud/image/upload/utrade/avatars/pic.webp",
            "avatar_public_id": "utrade/avatars/pic",
        },
        {
            "avatar_url": "https://res.cloudinary.com/utrade-test/image/upload/utrade/sales/item.webp",
            "avatar_public_id": "utrade/sales/item",
        },
        {"avatar_url": AVATAR_URL_1},
        {"avatar_public_id": AVATAR_ID_1},
        {"avatar_url": AVATAR_URL_1, "avatar_public_id": ""},
        {"avatar_url": "", "avatar_public_id": AVATAR_ID_1},
    ],
    ids=[
        "external_host",
        "other_cloud",
        "wrong_folder",
        "only_url",
        "only_public_id",
        "url_with_empty_id",
        "empty_url_with_id",
    ],
)
def test_patch_me_rejects_invalid_or_incomplete_avatar(
    logged_client, user, cloudinary_config, payload, monkeypatch
):
    destroyed: list[str] = []
    monkeypatch.setattr(
        "cloudinary.uploader.destroy",
        lambda public_id, **kwargs: destroyed.append(public_id) or {"result": "ok"},
    )

    response = logged_client.patch(ME, payload, format="json")

    assert_error(response, 400, "INVALID_MEDIA_ASSET")
    user.refresh_from_db()
    assert user.avatar_url == ""
    assert user.avatar_public_id == ""
    assert destroyed == []


def test_patch_me_updating_only_name_keeps_existing_avatar(
    logged_client, user, cloudinary_config, django_capture_on_commit_callbacks, monkeypatch
):
    destroyed: list[str] = []
    monkeypatch.setattr(
        "cloudinary.uploader.destroy",
        lambda public_id, **kwargs: destroyed.append(public_id) or {"result": "ok"},
    )
    user.avatar_url = AVATAR_URL_1
    user.avatar_public_id = AVATAR_ID_1
    user.save(update_fields=["avatar_url", "avatar_public_id"])

    with django_capture_on_commit_callbacks(execute=True):
        response = logged_client.patch(ME, {"full_name": "Ana Nueva"}, format="json")

    assert response.status_code == 200, response.content
    assert response.json()["avatar_url"] == AVATAR_URL_1
    user.refresh_from_db()
    assert user.full_name == "Ana Nueva"
    assert user.avatar_url == AVATAR_URL_1
    assert user.avatar_public_id == AVATAR_ID_1
    assert destroyed == []
