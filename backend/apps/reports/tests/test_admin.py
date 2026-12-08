"""Acciones del Admin de reportes: piden nota y delegan en resolve_report."""

import uuid
from decimal import Decimal

import pytest
from django.contrib.admin.helpers import ACTION_CHECKBOX_NAME
from django.contrib.admin.sites import site
from django.db import connection
from django.test import RequestFactory
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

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


def test_resolve_hiding_review_on_non_review_reports_shows_clear_error(
    admin_client, buyer, seller_report, active_sale
):
    sale_report = services.create_report(
        buyer,
        target_type=ReportTargetType.SALE,
        target_id=active_sale.id,
        category="PROHIBITED_ITEM",
        reason="Producto no permitido.",
    )
    for report in (seller_report, sale_report):
        response = _post_action(
            admin_client, "resolve_reports_hiding_review", [report], note="Nota."
        )
        messages = [str(message) for message in response.context["messages"]]
        assert any(
            "Solo se puede ocultar contenido en reportes de tipo Reseña." in message
            for message in messages
        )
        assert not any("no son válidos" in message for message in messages)
        report.refresh_from_db()
        assert report.status == ReportStatus.OPEN


def test_closed_reports_are_reported_as_errors(admin_client, seller_report):
    _post_action(admin_client, "dismiss_reports", [seller_report], note="No.")
    response = _post_action(admin_client, "resolve_reports", [seller_report], note="Sí.")
    messages = [str(message) for message in response.context["messages"]]
    assert any("ya fue resuelto" in message for message in messages)
    seller_report.refresh_from_db()
    assert seller_report.status == ReportStatus.DISMISSED


def test_changelist_and_detail_resolve_targets_with_links_and_fallback(
    admin_client, buyer, seller_profile, active_sale, seller_report, review_report, make_report
):
    rev_report, review = review_report
    sale_report = services.create_report(
        buyer,
        target_type=ReportTargetType.SALE,
        target_id=active_sale.id,
        category="PROHIBITED_ITEM",
        reason="No permitido.",
    )
    missing_id = uuid.uuid4()
    orphan_report = make_report(
        buyer, target_type=ReportTargetType.SALE, target_id=missing_id, reason="Eliminado."
    )

    changelist = admin_client.get(CHANGELIST)
    assert changelist.status_code == 200
    html = changelist.content.decode()

    seller_url = reverse("admin:sellers_sellerprofile_change", args=[seller_profile.id])
    sale_url = reverse("admin:sales_scheduledsale_change", args=[active_sale.id])
    review_url = reverse("admin:reviews_review_change", args=[review.id])

    assert f'href="{seller_url}"' in html
    assert seller_profile.venture_name in html
    assert f'href="{sale_url}"' in html
    assert f"{active_sale.title} — {seller_profile.venture_name}" in html
    assert f'href="{review_url}"' in html
    assert f"{seller_profile.venture_name} — autora@example.com (1★)" in html
    assert f"Objeto eliminado ({missing_id})" in html

    # En la vista de detalle ChangeList.get_results no corre: target_summary resuelve vía fallback.
    for report, expected in (
        (seller_report, f'href="{seller_url}"'),
        (sale_report, f'href="{sale_url}"'),
        (rev_report, f'href="{review_url}"'),
        (orphan_report, f"Objeto eliminado ({missing_id})"),
    ):
        detail = admin_client.get(reverse("admin:reports_report_change", args=[report.pk]))
        assert detail.status_code == 200
        assert expected in detail.content.decode()


def test_changelist_preloads_targets_without_n_plus_one(
    admin_client,
    buyer,
    other_buyer,
    seller_profile,
    other_seller_profile,
    active_sale,
    make_sale,
    make_delivered,
    make_report,
):
    author1 = _make_buyer("n1@example.com")
    review1 = review_services.create_review(author1, make_delivered(author1).id, rating=4)
    make_report(buyer, target_type=ReportTargetType.SELLER, target_id=seller_profile.id)
    make_report(buyer, target_type=ReportTargetType.SALE, target_id=active_sale.id)
    make_report(buyer, target_type=ReportTargetType.REVIEW, target_id=review1.id)

    with CaptureQueriesContext(connection) as ctx_three:
        assert admin_client.get(CHANGELIST).status_code == 200

    author2 = _make_buyer("n2@example.com")
    review2 = review_services.create_review(author2, make_delivered(author2).id, rating=5)
    second_sale = make_sale(seller=other_seller_profile, title="Segunda venta")
    make_report(other_buyer, target_type=ReportTargetType.SELLER, target_id=other_seller_profile.id)
    make_report(other_buyer, target_type=ReportTargetType.SALE, target_id=second_sale.id)
    make_report(other_buyer, target_type=ReportTargetType.REVIEW, target_id=review2.id)

    with CaptureQueriesContext(connection) as ctx_six:
        assert admin_client.get(CHANGELIST).status_code == 200

    assert len(ctx_six) == len(ctx_three)
