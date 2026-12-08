"""Fixtures de reportes: reutilizan las de reviews, reservations y sales."""

import pytest

from apps.reports.models import Report, ReportCategory, ReportTargetType
from apps.reviews.tests.conftest import (  # noqa: F401  (fixtures reutilizadas)
    _client_for,
    _make_buyer,
    _make_seller,
    active_sale,
    buyer,
    buyer_client,
    make_delivered,
    make_item,
    make_reservation,
    make_review,
    make_sale,
    other_buyer,
    other_buyer_client,
    other_seller_profile,
    seller_client,
    seller_profile,
)


@pytest.fixture
def make_report(db):
    """Report por ORM (sin servicios)."""

    def _make(reporter, *, target_type=ReportTargetType.SELLER, target_id, **fields) -> Report:
        data = {"category": ReportCategory.FRAUD, "reason": "No entregó lo publicado."}
        data.update(fields)
        return Report.objects.create(
            reporter=reporter, target_type=target_type, target_id=target_id, **data
        )

    return _make
