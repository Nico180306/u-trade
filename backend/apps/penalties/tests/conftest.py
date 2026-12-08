"""Fixtures de penalizaciones: reutilizan las de reservations y sales."""

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.penalties.models import UserPenaltyStrike, UserSuspension
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import (  # noqa: F401  (fixtures reutilizadas)
    _client_for,
    _make_buyer,
    _make_seller,
    buyer,
    buyer_client,
    make_item,
    make_reservation,
    make_sale,
    other_buyer,
    other_buyer_client,
    seller_profile,
)
from apps.sales.models import SaleStatus


def closed_sale_times(*, ended_minutes_ago: int = 121) -> dict:
    """PUBLISHED cuya venta terminó hace `ended_minutes_ago` minutos (CLOSED si > 120)."""
    now = timezone.now()
    ends_at = now - timedelta(minutes=ended_minutes_ago)
    return {
        "status": SaleStatus.PUBLISHED,
        "starts_at": ends_at - timedelta(hours=2),
        "ends_at": ends_at,
    }


@pytest.fixture
def closed_sale(seller_profile, make_sale):  # noqa: F811
    return make_sale(seller_profile, **closed_sale_times())


@pytest.fixture
def closed_item(closed_sale, make_item):  # noqa: F811
    return make_item(closed_sale)


@pytest.fixture
def make_no_show(closed_sale, closed_item, make_reservation):  # noqa: F811
    """Reserva NO_SHOW por ORM (sin servicios), para tests de modelos."""

    def _make(user) -> Reservation:
        return make_reservation(
            closed_sale, user, [(closed_item, 1)], status=ReservationStatus.NO_SHOW
        )

    return _make


@pytest.fixture
def make_strike(make_no_show):
    def _make(user, **fields) -> UserPenaltyStrike:
        return UserPenaltyStrike.objects.create(user=user, reservation=make_no_show(user), **fields)

    return _make


@pytest.fixture
def make_suspension(db):
    def _make(user, *, starts_at=None, days: int = 7, **fields) -> UserSuspension:
        starts_at = starts_at or timezone.now()
        return UserSuspension.objects.create(
            user=user, starts_at=starts_at, ends_at=starts_at + timedelta(days=days), **fields
        )

    return _make
