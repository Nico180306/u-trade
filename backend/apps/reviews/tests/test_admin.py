"""Acciones de moderación del Admin de reseñas: piden motivo y delegan en moderate_review."""

from decimal import Decimal

import pytest
from django.contrib.admin.helpers import ACTION_CHECKBOX_NAME
from django.contrib.admin.sites import site
from django.test import RequestFactory

from apps.accounts.models import User
from apps.core.models import AuditLog
from apps.reviews import services
from apps.reviews.models import Review
from apps.reviews.tests.conftest import _make_buyer

pytestmark = pytest.mark.django_db

CHANGELIST = "/admin/reviews/review/"


def _post_action(client, action, reviews, *, reason=None):
    data = {"action": action, ACTION_CHECKBOX_NAME: [str(review.pk) for review in reviews]}
    if reason is not None:
        data.update(apply="1", reason=reason)
    return client.post(CHANGELIST, data, follow=reason is not None)


@pytest.fixture
def reviews(seller_profile, make_delivered):
    happy, angry = _make_buyer("feliz@example.com"), _make_buyer("molesto@example.com")
    good = services.create_review(happy, make_delivered(happy).id, rating=5)
    bad = services.create_review(angry, make_delivered(angry).id, rating=1)
    return good, bad


def test_only_service_actions_are_exposed(admin_user):
    request = RequestFactory().get("/admin/")
    request.user = admin_user
    assert set(site._registry[Review].get_actions(request)) == {"hide_reviews", "restore_reviews"}


def test_actions_require_change_permission(db):
    staff = User.objects.create_user(email="staff@example.com", password="x", is_staff=True)
    request = RequestFactory().get("/admin/")
    request.user = staff
    assert site._registry[Review].get_actions(request) == {}


def test_hide_action_first_asks_for_a_reason(admin_client, reviews):
    response = _post_action(admin_client, "hide_reviews", [reviews[1]])
    assert response.status_code == 200
    assert response.templates[0].name == "admin/reviews/reason_form.html"
    reviews[1].refresh_from_db()
    assert reviews[1].hidden_at is None


def test_hide_action_requires_a_non_empty_reason(admin_client, reviews):
    response = _post_action(admin_client, "hide_reviews", [reviews[1]], reason="   ")
    assert response.status_code == 200
    assert "reason" in response.context["form"].errors
    reviews[1].refresh_from_db()
    assert reviews[1].hidden_at is None


def test_hide_action_delegates_to_service_and_recounts(
    admin_client, admin_user, seller_profile, reviews
):
    response = _post_action(admin_client, "hide_reviews", [reviews[1]], reason="Ofensiva.")
    assert response.status_code == 200
    reviews[1].refresh_from_db()
    assert reviews[1].hidden_by == admin_user and reviews[1].hide_reason == "Ofensiva."
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count) == (Decimal("5.00"), 1)
    assert AuditLog.objects.filter(entity_id=reviews[1].id, action="REVIEW_HIDDEN").exists()


def test_restore_action_and_domain_errors_are_reported(admin_client, seller_profile, reviews):
    good, bad = reviews
    _post_action(admin_client, "hide_reviews", [bad], reason="Ofensiva.")

    response = _post_action(admin_client, "restore_reviews", [good, bad], reason="Apelación.")

    messages = [str(message) for message in response.context["messages"]]
    assert "1 elemento(s) procesado(s)." in messages
    assert any("no está oculta" in message for message in messages)
    bad.refresh_from_db()
    assert bad.hidden_at is None
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count) == (Decimal("3.00"), 2)


def test_change_form_is_read_only(admin_client, reviews):
    url = f"{CHANGELIST}{reviews[0].pk}/change/"
    assert admin_client.get(url).status_code == 200
    response = admin_client.post(url, {"rating": 1})
    assert response.status_code == 403
    reviews[0].refresh_from_db()
    assert reviews[0].rating == 5
