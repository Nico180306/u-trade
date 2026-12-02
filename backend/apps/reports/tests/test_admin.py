"""Acciones del Admin de reportes: piden nota y delegan en resolve_report."""

from decimal import Decimal

import pytest
from django.contrib.admin.helpers import ACTION_CHECKBOX_NAME
from django.contrib.admin.sites import site
from django.test import RequestFactory

from apps.reports import services
from apps.reports.models import Report, ReportStatus, ReportTargetType
from apps.reviews import services as review_services
from apps.reviews.tests.conftest import _make_buyer

pytestmark = pytest.mark.django_db

CHANGELIST = "/admin/reports/report/"


def _post_action(client, action, reports, *, note=None):
    data = {"action": action, ACTION_CHECKBOX_NAME: [str(report.pk) for report in reports]}
    if note is not None:
        data.update(apply="1", reason=note)
    return client.post(CHANGELIST, data, follow=note is not None)


@pytest.fixture
def review_report(seller_profile, make_delivered):
    author = _make_buyer("autora@example.com")
    review = review_services.create_review(author, make_delivered(author).id, rating=1)
    reporter = _make_buyer("testigo@example.com")
    report = services.create_report(
        reporter,
        target_type=ReportTargetType.REVIEW,
        target_id=review.id,
        category="HARASSMENT",
        reason="Insultos.",
    )
    return report, review


@pytest.fixture
def seller_report(buyer, seller_profile):
    return services.create_report(
        buyer,
        target_type=ReportTargetType.SELLER,
        target_id=seller_profile.id,
        category="FRAUD",
        reason="No entregó.",
    )


def test_only_service_actions_are_exposed(admin_user):
    request = RequestFactory().get("/admin/")
    request.user = admin_user
    assert set(site._registry[Report].get_actions(request)) == {
        "resolve_reports",
        "resolve_reports_hiding_review",
        "dismiss_reports",
    }


def test_action_first_asks_for_a_note(admin_client, seller_report):
    response = _post_action(admin_client, "resolve_reports", [seller_report])
    assert response.status_code == 200
    assert response.templates[0].name == "admin/reviews/reason_form.html"
    seller_report.refresh_from_db()
    assert seller_report.status == ReportStatus.OPEN


@pytest.mark.parametrize(
    ("action", "status"),
    [("resolve_reports", ReportStatus.RESOLVED), ("dismiss_reports", ReportStatus.DISMISSED)],
)
def test_resolve_and_dismiss_delegate_to_service(
    admin_client, admin_user, seller_report, action, status
):
    _post_action(admin_client, action, [seller_report], note="Revisado.")
    seller_report.refresh_from_db()
    assert seller_report.status == status
    assert seller_report.resolved_by == admin_user and seller_report.resolution_note == "Revisado."


def test_resolve_hiding_review_hides_and_recounts(admin_client, seller_profile, review_report):
    report, review = review_report
    _post_action(admin_client, "resolve_reports_hiding_review", [report], note="Insultos.")
    report.refresh_from_db()
    review.refresh_from_db()
    assert report.status == ReportStatus.RESOLVED
    assert review.hidden_at is not None and review.hide_reason == "Insultos."
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count) == (Decimal("0.00"), 0)


def test_resolve_hiding_review_on_seller_report_is_reported_as_error(admin_client, seller_report):
    response = _post_action(
        admin_client, "resolve_reports_hiding_review", [seller_report], note="Nota."
    )
    messages = [str(message) for message in response.context["messages"]]
    assert any("no son válidos" in message for message in messages)
    seller_report.refresh_from_db()
    assert seller_report.status == ReportStatus.OPEN


def test_closed_reports_are_reported_as_errors(admin_client, seller_report):
    _post_action(admin_client, "dismiss_reports", [seller_report], note="No.")
    response = _post_action(admin_client, "resolve_reports", [seller_report], note="Sí.")
    messages = [str(message) for message in response.context["messages"]]
    assert any("ya fue resuelto" in message for message in messages)
    seller_report.refresh_from_db()
    assert seller_report.status == ReportStatus.DISMISSED
