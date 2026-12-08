"""API de reportes: POST /api/v1/reports/ (no hay listado: gestión exclusiva desde Admin).

Autenticación, proxy, CSRF, visibilidad pública del objetivo (404 sin enumerar ids), auto-reporte,
duplicados y formato uniforme de errores.
"""

import uuid

import pytest

from apps.core.testing import assert_error, make_client
from apps.reports.models import Report
from apps.reviews import services as review_services
from apps.reviews.tests.conftest import _make_buyer
from apps.sales.models import SaleStatus

pytestmark = pytest.mark.django_db

URL = "/api/v1/reports/"


def payload(target_type, target_id, **overrides) -> dict:
    data = {
        "target_type": target_type,
        "target_id": str(target_id),
        "category": "FRAUD",
        "reason": "No entregó lo publicado.",
    }
    data.update(overrides)
    return data


@pytest.fixture
def visible_review(seller_profile, make_delivered):
    author = _make_buyer("autora@example.com")
    return review_services.create_review(author, make_delivered(author).id, rating=1)


def test_anonymous_cannot_report(seller_profile):
    response = make_client().post(URL, payload("SELLER", seller_profile.id), format="json")
    assert_error(response, 403, "NOT_AUTHENTICATED")
    assert not Report.objects.exists()


def test_requests_without_proxy_secret_are_rejected():
    assert_error(make_client(proxy=False).post(URL, {}), 403, "FORBIDDEN_PROXY")


def test_report_without_csrf_token_is_rejected(buyer_client, seller_profile):
    buyer_client.defaults.pop("HTTP_X_CSRFTOKEN")
    response = buyer_client.post(URL, payload("SELLER", seller_profile.id), format="json")
    assert_error(response, 403, "CSRF_FAILED")
    assert not Report.objects.exists()


def test_create_report_returns_201(buyer_client, seller_profile):
    response = buyer_client.post(
        URL, payload("SELLER", seller_profile.id, reason="  Me estafó.  "), format="json"
    )
    assert response.status_code == 201, response.content
    body = response.json()
    assert set(body) == {"id", "target_type", "target_id", "category", "status", "created_at"}
    assert (body["target_type"], body["target_id"]) == ("SELLER", str(seller_profile.id))
    assert (body["category"], body["status"]) == ("FRAUD", "OPEN")
    report = Report.objects.get(pk=body["id"])
    assert report.reason == "Me estafó."


def test_report_sale_and_review(buyer_client, seller_profile, make_sale, visible_review):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    assert buyer_client.post(URL, payload("SALE", sale.id), format="json").status_code == 201
    response = buyer_client.post(
        URL, payload("REVIEW", visible_review.id, category="HARASSMENT"), format="json"
    )
    assert response.status_code == 201


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"target_type": "USER"}, "target_type"),
        ({"target_id": "no-es-uuid"}, "target_id"),
        ({"category": "NOPE"}, "category"),
        ({"reason": "   "}, "reason"),
        ({"reason": "x" * 501}, "reason"),
    ],
)
def test_invalid_payload_is_400(buyer_client, seller_profile, overrides, field):
    response = buyer_client.post(
        URL, {**payload("SELLER", seller_profile.id), **overrides}, format="json"
    )
    assert field in assert_error(response, 400, "VALIDATION_ERROR")["details"]
    assert not Report.objects.exists()


def test_invisible_targets_are_404(
    buyer_client, seller_profile, make_sale, admin_user, visible_review
):
    draft = make_sale(seller_profile)
    review_services.moderate_review(
        visible_review.id, admin_user=admin_user, hidden=True, reason="Spam."
    )
    for target_type, target_id in (
        ("SELLER", uuid.uuid4()),
        ("SALE", draft.id),
        ("REVIEW", visible_review.id),
    ):
        response = buyer_client.post(URL, payload(target_type, target_id), format="json")
        assert_error(response, 404, "NOT_FOUND")
    assert not Report.objects.exists()


def test_own_target_is_403(seller_profile, seller_client):
    response = seller_client.post(URL, payload("SELLER", seller_profile.id), format="json")
    assert_error(response, 403, "CANNOT_REPORT_OWN_TARGET")


def test_duplicate_open_report_is_409(buyer_client, seller_profile):
    buyer_client.post(URL, payload("SELLER", seller_profile.id), format="json")
    response = buyer_client.post(
        URL, payload("SELLER", seller_profile.id, category="SPAM"), format="json"
    )
    assert_error(response, 409, "REPORT_ALREADY_EXISTS")
    assert Report.objects.count() == 1


@pytest.mark.parametrize("method", ["get", "put", "patch", "delete"])
def test_only_post_is_exposed(buyer_client, method):
    response = getattr(buyer_client, method)(URL)
    assert_error(response, 405, "METHOD_NOT_ALLOWED")
