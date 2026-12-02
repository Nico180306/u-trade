"""reports.services: create_report (visibilidad, auto-reporte, duplicado) y resolve_report."""

import uuid
from decimal import Decimal

import pytest

from apps.core.exceptions import DomainError
from apps.core.models import AuditLog
from apps.reports import services
from apps.reports.models import Report, ReportCategory, ReportStatus, ReportTargetType
from apps.reviews import services as review_services
from apps.reviews.tests.conftest import _make_buyer, closed_sale_times
from apps.sales.models import SaleStatus

pytestmark = pytest.mark.django_db

SELLER, SALE, REVIEW = ReportTargetType.SELLER, ReportTargetType.SALE, ReportTargetType.REVIEW


def report(reporter, target_type, target_id, **overrides):
    data = {"category": ReportCategory.FRAUD, "reason": "  No entregó lo publicado.  "}
    data.update(overrides)
    return services.create_report(reporter, target_type=target_type, target_id=target_id, **data)


def _code(excinfo) -> str:
    return excinfo.value.code


@pytest.fixture
def visible_review(seller_profile, make_delivered):
    author = _make_buyer("autora@example.com")
    return review_services.create_review(author, make_delivered(author).id, rating=1)


# --- create_report: camino feliz por tipo ----------------------------------------------------


def test_report_a_seller(buyer, seller_profile):
    created = report(buyer, SELLER, seller_profile.id)
    assert created.status == ReportStatus.OPEN
    assert (created.target_type, created.target_id) == (SELLER, seller_profile.id)
    assert created.reason == "No entregó lo publicado."
    log = AuditLog.objects.get(entity_id=created.id)
    assert log.action == "REPORT_CREATED" and log.actor == buyer
    assert log.metadata == {
        "target_type": "SELLER",
        "target_id": str(seller_profile.id),
        "category": "FRAUD",
    }


@pytest.mark.parametrize(
    "sale_fields",
    [
        {"status": SaleStatus.PUBLISHED},
        closed_sale_times(),
        {"status": SaleStatus.CANCELLED},
    ],
    ids=["published-upcoming", "published-closed", "cancelled"],
)
def test_report_a_non_draft_sale(buyer, seller_profile, make_sale, sale_fields):
    sale = make_sale(seller_profile, **sale_fields)
    assert report(buyer, SALE, sale.id).target_id == sale.id


def test_report_a_visible_review_even_as_the_reviewed_seller(seller_profile, visible_review):
    """El vendedor reseñado puede reportar una reseña sobre su emprendimiento (no es suya)."""
    created = report(seller_profile.user, REVIEW, visible_review.id, category="HARASSMENT")
    assert created.target_type == REVIEW


# --- create_report: visibilidad pública (404 sin enumerar ids) -------------------------------


def test_unknown_targets_are_not_found(buyer):
    for target_type in (SELLER, SALE, REVIEW):
        with pytest.raises(DomainError) as exc:
            report(buyer, target_type, uuid.uuid4())
        assert _code(exc) == "NOT_FOUND" and exc.value.status_code == 404


def test_inactive_seller_is_not_found(buyer, seller_profile):
    seller_profile.is_active = False
    seller_profile.save(update_fields=["is_active"])
    with pytest.raises(DomainError) as exc:
        report(buyer, SELLER, seller_profile.id)
    assert _code(exc) == "NOT_FOUND"


def test_draft_sale_is_not_found(buyer, seller_profile, make_sale):
    sale = make_sale(seller_profile)  # DRAFT por defecto
    with pytest.raises(DomainError) as exc:
        report(buyer, SALE, sale.id)
    assert _code(exc) == "NOT_FOUND"


def test_sale_of_inactive_seller_is_not_found(buyer, seller_profile, make_sale):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    seller_profile.is_active = False
    seller_profile.save(update_fields=["is_active"])
    with pytest.raises(DomainError) as exc:
        report(buyer, SALE, sale.id)
    assert _code(exc) == "NOT_FOUND"


def test_hidden_review_is_not_found(buyer, admin_user, visible_review):
    review_services.moderate_review(
        visible_review.id, admin_user=admin_user, hidden=True, reason="Spam."
    )
    with pytest.raises(DomainError) as exc:
        report(buyer, REVIEW, visible_review.id)
    assert _code(exc) == "NOT_FOUND"


def test_review_of_inactive_seller_is_not_found(buyer, seller_profile, visible_review):
    seller_profile.is_active = False
    seller_profile.save(update_fields=["is_active"])
    with pytest.raises(DomainError) as exc:
        report(buyer, REVIEW, visible_review.id)
    assert _code(exc) == "NOT_FOUND"


def test_target_type_does_not_cross_match(buyer, seller_profile):
    """Un id de vendedor reportado como SALE no existe como venta."""
    with pytest.raises(DomainError) as exc:
        report(buyer, SALE, seller_profile.id)
    assert _code(exc) == "NOT_FOUND"


# --- create_report: auto-reporte y duplicados ------------------------------------------------


def test_cannot_report_own_seller_profile(seller_profile):
    with pytest.raises(DomainError) as exc:
        report(seller_profile.user, SELLER, seller_profile.id)
    assert _code(exc) == "CANNOT_REPORT_OWN_TARGET" and exc.value.status_code == 403
    assert not Report.objects.exists()


def test_cannot_report_own_sale(seller_profile, make_sale):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    with pytest.raises(DomainError) as exc:
        report(seller_profile.user, SALE, sale.id)
    assert _code(exc) == "CANNOT_REPORT_OWN_TARGET"


def test_cannot_report_own_review(visible_review):
    with pytest.raises(DomainError) as exc:
        report(visible_review.buyer, REVIEW, visible_review.id)
    assert _code(exc) == "CANNOT_REPORT_OWN_TARGET"


def test_duplicate_open_report_is_a_conflict(buyer, seller_profile):
    report(buyer, SELLER, seller_profile.id)
    with pytest.raises(DomainError) as exc:
        report(buyer, SELLER, seller_profile.id, category=ReportCategory.SPAM)
    assert _code(exc) == "REPORT_ALREADY_EXISTS" and exc.value.status_code == 409
    assert Report.objects.count() == 1


def test_can_report_again_after_resolution(buyer, admin_user, seller_profile):
    first = report(buyer, SELLER, seller_profile.id)
    services.resolve_report(
        first.id,
        admin_user=admin_user,
        status=ReportStatus.DISMISSED,
        resolution_note="Sin mérito.",
    )
    second = report(buyer, SELLER, seller_profile.id)
    assert second.status == ReportStatus.OPEN and second.id != first.id


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"category": "NOPE"}, "category"),
        ({"reason": "   "}, "reason"),
        ({"reason": "x" * 501}, "reason"),
    ],
)
def test_invalid_payload_is_a_validation_error(buyer, seller_profile, overrides, field):
    with pytest.raises(DomainError) as exc:
        report(buyer, SELLER, seller_profile.id, **overrides)
    assert _code(exc) == "VALIDATION_ERROR" and field in exc.value.details


def test_invalid_target_type_and_id_are_validation_errors(buyer, seller_profile):
    with pytest.raises(DomainError) as exc:
        report(buyer, "USER", seller_profile.id)
    assert "target_type" in exc.value.details
    with pytest.raises(DomainError) as exc:
        report(buyer, SELLER, "no-es-uuid")
    assert "target_id" in exc.value.details


# --- resolve_report --------------------------------------------------------------------------


@pytest.mark.parametrize("status", [ReportStatus.RESOLVED, ReportStatus.DISMISSED])
def test_resolve_closes_the_report(buyer, admin_user, seller_profile, status):
    created = report(buyer, SELLER, seller_profile.id)
    resolved = services.resolve_report(
        created.id, admin_user=admin_user, status=status, resolution_note="  Revisado.  "
    )
    assert resolved.status == status and resolved.resolved_by == admin_user
    assert resolved.resolved_at is not None and resolved.resolution_note == "Revisado."
    log = AuditLog.objects.filter(entity_id=created.id).latest("created_at")
    assert log.action == f"REPORT_{status}" and log.actor == admin_user
    assert log.metadata["review_hidden"] is False


def test_resolve_with_hide_review_hides_and_recounts(admin_user, seller_profile, visible_review):
    reporter = _make_buyer("testigo@example.com")
    created = report(reporter, REVIEW, visible_review.id, category="HARASSMENT")
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count) == (Decimal("1.00"), 1)

    services.resolve_report(
        created.id,
        admin_user=admin_user,
        status=ReportStatus.RESOLVED,
        resolution_note="Insultos al vendedor.",
        hide_review=True,
    )

    visible_review.refresh_from_db()
    assert visible_review.hidden_by == admin_user
    assert visible_review.hide_reason == "Insultos al vendedor."
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count) == (Decimal("0.00"), 0)
    log = AuditLog.objects.filter(entity_id=created.id).latest("created_at")
    assert log.metadata["review_hidden"] is True


def test_resolve_with_hide_review_on_already_hidden_review_still_resolves(
    admin_user, visible_review
):
    reporter = _make_buyer("testigo@example.com")
    created = report(reporter, REVIEW, visible_review.id)
    review_services.moderate_review(
        visible_review.id, admin_user=admin_user, hidden=True, reason="Moderada antes."
    )
    resolved = services.resolve_report(
        created.id,
        admin_user=admin_user,
        status=ReportStatus.RESOLVED,
        resolution_note="Ya estaba oculta.",
        hide_review=True,
    )
    assert resolved.status == ReportStatus.RESOLVED
    visible_review.refresh_from_db()
    assert visible_review.hide_reason == "Moderada antes."


def test_resolve_already_closed_report_rolls_back_review_hiding(admin_user, visible_review):
    reporter = _make_buyer("testigo@example.com")
    created = report(reporter, REVIEW, visible_review.id)
    services.resolve_report(
        created.id, admin_user=admin_user, status=ReportStatus.DISMISSED, resolution_note="No."
    )
    with pytest.raises(DomainError) as exc:
        services.resolve_report(
            created.id,
            admin_user=admin_user,
            status=ReportStatus.RESOLVED,
            resolution_note="Cambio de opinión.",
            hide_review=True,
        )
    assert _code(exc) == "REPORT_NOT_OPEN" and exc.value.status_code == 409
    visible_review.refresh_from_db()
    assert visible_review.hidden_at is None, "La ocultación debe revertirse con el 409"


@pytest.mark.parametrize(
    ("target", "status"),
    [("seller", ReportStatus.RESOLVED), ("review", ReportStatus.DISMISSED)],
)
def test_hide_review_requires_resolved_review_report(
    buyer, admin_user, seller_profile, visible_review, target, status
):
    target_type, target_id = (
        (SELLER, seller_profile.id) if target == "seller" else (REVIEW, visible_review.id)
    )
    created = report(buyer, target_type, target_id)
    with pytest.raises(DomainError) as exc:
        services.resolve_report(
            created.id,
            admin_user=admin_user,
            status=status,
            resolution_note="Nota.",
            hide_review=True,
        )
    assert _code(exc) == "VALIDATION_ERROR" and "hide_review" in exc.value.details


@pytest.mark.parametrize("note", ["", "  ", None])
def test_resolution_note_is_required(buyer, admin_user, seller_profile, note):
    created = report(buyer, SELLER, seller_profile.id)
    with pytest.raises(DomainError) as exc:
        services.resolve_report(
            created.id, admin_user=admin_user, status=ReportStatus.RESOLVED, resolution_note=note
        )
    assert _code(exc) == "RESOLUTION_NOTE_REQUIRED"


def test_resolve_to_open_is_invalid(buyer, admin_user, seller_profile):
    created = report(buyer, SELLER, seller_profile.id)
    with pytest.raises(DomainError) as exc:
        services.resolve_report(
            created.id, admin_user=admin_user, status=ReportStatus.OPEN, resolution_note="x"
        )
    assert "status" in exc.value.details


def test_only_staff_can_resolve(buyer, other_buyer, seller_profile):
    created = report(buyer, SELLER, seller_profile.id)
    with pytest.raises(DomainError) as exc:
        services.resolve_report(
            created.id, admin_user=other_buyer, status=ReportStatus.RESOLVED, resolution_note="x"
        )
    assert _code(exc) == "PERMISSION_DENIED"


def test_resolve_unknown_report_is_not_found(admin_user):
    with pytest.raises(DomainError) as exc:
        services.resolve_report(
            uuid.uuid4(), admin_user=admin_user, status=ReportStatus.RESOLVED, resolution_note="x"
        )
    assert _code(exc) == "NOT_FOUND"


def test_reports_do_not_touch_reputation(buyer, seller_profile, visible_review):
    seller_profile.refresh_from_db()
    before = (seller_profile.avg_rating, seller_profile.reviews_count, seller_profile.updated_at)
    report(buyer, REVIEW, visible_review.id)
    seller_profile.refresh_from_db()
    assert (seller_profile.avg_rating, seller_profile.reviews_count, seller_profile.updated_at) == (
        before
    )
