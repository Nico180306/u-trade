"""Funciones puras de reglas temporales y consultas de solo lectura."""

from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.testing import write_statements
from apps.reservations import selectors
from apps.reservations.models import Reservation, ReservationStatus
from apps.sales.models import SaleStatus, ScheduledSale

M = timedelta(minutes=1)


def _sale(starts_at, ends_at, status=SaleStatus.PUBLISHED) -> ScheduledSale:
    return ScheduledSale(starts_at=starts_at, ends_at=ends_at, status=status)


def _reservation(sale, created_at, status=ReservationStatus.CONFIRMED) -> Reservation:
    return Reservation(sale=sale, created_at=created_at, status=status)


NOW = timezone.now().replace(microsecond=0)


# --- Cancelación -----------------------------------------------------------------------------


def test_cancel_deadline_is_30_minutes_before_end():
    sale = _sale(NOW, NOW + 120 * M)
    assert selectors.cancel_deadline_at(sale) == NOW + 90 * M


def test_can_cancel_boundaries():
    sale = _sale(NOW - 60 * M, NOW + 120 * M)
    reservation = _reservation(sale, NOW - 10 * M)
    deadline = selectors.cancel_deadline_at(sale)
    assert selectors.can_cancel(reservation, deadline) is True
    assert selectors.can_cancel(reservation, deadline + timedelta(microseconds=1)) is False


@pytest.mark.parametrize(
    "status",
    [s for s in ReservationStatus.values if s != ReservationStatus.CONFIRMED],
)
def test_only_confirmed_can_be_cancelled(status):
    sale = _sale(NOW - 60 * M, NOW + 120 * M)
    assert selectors.can_cancel(_reservation(sale, NOW, status), NOW) is False


def test_cannot_cancel_when_sale_is_not_published():
    sale = _sale(NOW + 60 * M, NOW + 120 * M, status=SaleStatus.CANCELLED)
    assert selectors.can_cancel(_reservation(sale, NOW), NOW) is False


# --- Liberación ------------------------------------------------------------------------------


def test_release_available_at_uses_the_latest_of_start_and_creation():
    sale = _sale(NOW, NOW + 120 * M)
    early = _reservation(sale, NOW - 60 * M)  # reservó en UPCOMING
    late = _reservation(sale, NOW + 10 * M)  # reservó ya en ACTIVE
    assert selectors.release_available_at(early) == NOW + 30 * M
    assert selectors.release_available_at(late) == NOW + 40 * M


def test_can_release_boundaries():
    sale = _sale(NOW, NOW + 120 * M)
    reservation = _reservation(sale, NOW - 60 * M)
    available_at = NOW + 30 * M
    assert selectors.can_release(reservation, available_at - timedelta(microseconds=1)) is False
    assert selectors.can_release(reservation, available_at) is True


@pytest.mark.parametrize(
    ("offset", "allowed"),
    [(-1 * M, False), (60 * M, True), (120 * M, False), (180 * M, False)],
    ids=["upcoming", "active", "reconciling-start", "reconciling"],
)
def test_release_only_while_active(offset, allowed):
    sale = _sale(NOW, NOW + 120 * M)
    reservation = _reservation(sale, NOW - 600 * M)
    assert selectors.can_release(reservation, NOW + offset) is allowed


def test_cannot_release_non_confirmed():
    sale = _sale(NOW - 60 * M, NOW + 120 * M)
    reservation = _reservation(sale, NOW - 60 * M, ReservationStatus.CANCELLED_BY_BUYER)
    assert selectors.can_release(reservation, NOW) is False


# --- Consultas -------------------------------------------------------------------------------


@pytest.mark.django_db
def test_buyer_queries_are_scoped_and_read_only(
    buyer, other_buyer, active_sale, brownie, make_reservation
):
    mine = make_reservation(active_sale, buyer, [(brownie, 1)])
    theirs = make_reservation(active_sale, other_buyer, [(brownie, 1)])
    with CaptureQueriesContext(connection) as ctx:
        listed = list(selectors.list_buyer_reservations(buyer))
        assert selectors.get_buyer_reservation(buyer, theirs.id) is None
        found = selectors.get_buyer_reservation(buyer, mine.id)
    assert [r.pk for r in listed] == [mine.pk] and found.pk == mine.pk
    assert write_statements(ctx) == []


@pytest.mark.django_db
def test_seller_queries_are_scoped_to_the_owner(
    seller_profile, other_seller_profile, buyer, active_sale, brownie, make_reservation
):
    reservation = make_reservation(active_sale, buyer, [(brownie, 1)])
    assert [
        r.pk for r in selectors.list_sale_reservations_for_seller(seller_profile, active_sale.id)
    ] == [reservation.pk]
    assert (
        list(selectors.list_sale_reservations_for_seller(other_seller_profile, active_sale.id))
        == []
    )
    assert selectors.get_seller_reservation(other_seller_profile, reservation.id) is None
    assert selectors.get_seller_reservation(seller_profile, reservation.id).pk == reservation.pk
