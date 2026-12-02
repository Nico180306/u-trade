"""Constraints de Report y admin de solo lectura."""

import uuid
from contextlib import contextmanager

import pytest
from django.contrib.admin.sites import site
from django.db import IntegrityError, transaction
from django.test import RequestFactory
from django.utils import timezone

from apps.reports.models import Report, ReportCategory, ReportStatus, ReportTargetType

pytestmark = pytest.mark.django_db


@contextmanager
def _violates(name: str):
    with pytest.raises(IntegrityError) as exc:
        with transaction.atomic():
            yield
    assert exc.value.__cause__.diag.constraint_name == name


def _resolve(report, status=ReportStatus.RESOLVED, **fields):
    values = {"status": status, "resolved_at": timezone.now(), "resolution_note": "Revisado."}
    values.update(fields)
    Report.objects.filter(pk=report.pk).update(**values)
    report.refresh_from_db()
    return report


def test_report_defaults(buyer, seller_profile, make_report):
    report = make_report(buyer, target_id=seller_profile.id)
    assert report.status == ReportStatus.OPEN
    assert report.resolved_at is None and report.resolved_by is None
    assert report.resolution_note == ""
    assert list(buyer.reports_filed.all()) == [report]


@pytest.mark.parametrize(
    ("field", "value", "constraint"),
    [
        ("target_type", "USER", "report_target_type_valid"),
        ("category", "NOPE", "report_category_valid"),
        ("status", "PENDING", "report_status_valid"),
    ],
)
def test_choices_are_enforced_by_the_database(buyer, make_report, field, value, constraint):
    report = make_report(buyer, target_id=uuid.uuid4())
    values = {field: value}
    if field == "status":
        # Un estado desconocido con resolución completa: solo puede fallar report_status_valid.
        values.update(resolved_at=timezone.now(), resolution_note="Revisado.")
    with _violates(constraint):
        Report.objects.filter(pk=report.pk).update(**values)


@pytest.mark.parametrize("reason", ["", "   ", "\n\t"])
def test_reason_must_not_be_blank(buyer, make_report, reason):
    with _violates("report_reason_not_blank"):
        make_report(buyer, target_id=uuid.uuid4(), reason=reason)


@pytest.mark.parametrize(
    "fields",
    [{"resolved_at": "now"}, {"resolution_note": "Nota prematura."}],
    ids=["resolved_at", "resolution_note"],
)
def test_open_report_has_no_resolution(buyer, make_report, fields):
    report = make_report(buyer, target_id=uuid.uuid4())
    values = {k: (timezone.now() if v == "now" else v) for k, v in fields.items()}
    with _violates("report_open_unresolved"):
        Report.objects.filter(pk=report.pk).update(**values)


@pytest.mark.parametrize("status", [ReportStatus.RESOLVED, ReportStatus.DISMISSED])
@pytest.mark.parametrize(
    "fields",
    [{"resolved_at": None}, {"resolution_note": ""}, {"resolution_note": "  "}],
    ids=["no-resolved-at", "empty-note", "blank-note"],
)
def test_closed_report_requires_resolution(buyer, make_report, status, fields):
    report = make_report(buyer, target_id=uuid.uuid4())
    with _violates("report_closed_complete"):
        _resolve(report, status, **fields)


@pytest.mark.parametrize("status", [ReportStatus.RESOLVED, ReportStatus.DISMISSED])
def test_resolution_is_legit_and_resolved_by_is_set_null(buyer, admin_user, make_report, status):
    report = _resolve(make_report(buyer, target_id=uuid.uuid4()), status, resolved_by=admin_user)
    assert report.status == status and report.resolved_by == admin_user
    admin_user.delete()
    report.refresh_from_db()
    assert report.resolved_by is None and report.status == status


def test_only_one_open_report_per_reporter_and_target(buyer, make_report):
    target = uuid.uuid4()
    make_report(buyer, target_id=target)
    with _violates("unique_open_report_per_reporter_target"):
        make_report(buyer, target_id=target, category=ReportCategory.SPAM)


def test_unique_open_is_scoped_to_reporter_and_target_type(buyer, other_buyer, make_report):
    target = uuid.uuid4()
    make_report(buyer, target_id=target)
    make_report(other_buyer, target_id=target)
    make_report(buyer, target_type=ReportTargetType.SALE, target_id=target)
    assert Report.objects.filter(target_id=target).count() == 3


@pytest.mark.parametrize("status", [ReportStatus.RESOLVED, ReportStatus.DISMISSED])
def test_closed_report_allows_reporting_again(buyer, make_report, status):
    target = uuid.uuid4()
    _resolve(make_report(buyer, target_id=target), status)
    make_report(buyer, target_id=target)
    assert Report.objects.filter(reporter=buyer, target_id=target).count() == 2


def test_admin_is_read_only_without_actions(admin_user):
    request = RequestFactory().get("/admin/")
    request.user = admin_user
    model_admin = site._registry[Report]
    assert model_admin.has_add_permission(request) is False
    assert model_admin.has_change_permission(request) is False
    assert model_admin.has_delete_permission(request) is False
    assert set(model_admin.get_readonly_fields(request)) == set(model_admin.fields)


def test_admin_changelist_renders(admin_client, buyer, make_report):
    make_report(buyer, target_id=uuid.uuid4())
    assert admin_client.get("/admin/reports/report/").status_code == 200
