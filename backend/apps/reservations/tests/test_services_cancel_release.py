"""Cancelación por el comprador y liberación por el vendedor (blueprint §5)."""

from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.reservations import services
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import (
    active_sale_times,
    assert_stock_invariant,
    audit_actions_for,
    backdate,
    reserve,
)
from apps.sales import services as sales_services
from apps.sales.models import SaleItem, SaleStatus
from apps.sellers.models import SellerProfile

pytestmark = pytest.mark.django_db


def _stock(item) -> int:
    return SaleItem.objects.values_list("available_stock", flat=True).get(pk=item.pk)


def _releases(profile) -> int:
    return SellerProfile.objects.values_list("releases_count", flat=True).get(pk=profile.pk)


# --- Cancelación por el comprador ------------------------------------------------------------


def test_buyer_cancels_and_stock_is_restored(
    buyer, active_sale, brownie, cookie, django_capture_on_commit_callbacks
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 2), (cookie, 1)])
    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        cancelled = services.cancel_reservation_by_buyer(buyer, reservation.id)

    assert cancelled.status == ReservationStatus.CANCELLED_BY_BUYER
    assert cancelled.cancelled_at is not None and cancelled.cancellation_reason == ""
    assert (_stock(brownie), _stock(cookie)) == (10, 10)
    assert_stock_invariant(brownie, cookie)
    assert audit_actions_for(reservation.id) == [
        "RESERVATION_CREATED",
        "RESERVATION_CANCELLED_BY_BUYER",
    ]
    assert len(callbacks) == 1
    assert mail.outbox[-1].to == [buyer.email]
    assert reservation.public_code in mail.outbox[-1].subject


def test_buyer_can_cancel_in_upcoming_phase(buyer, published_sale, make_item):
    item = make_item(published_sale)
    reservation, _ = reserve(buyer, published_sale, [(item, 3)])
    services.cancel_reservation_by_buyer(buyer, reservation.id)
    assert _stock(item) == 10


@pytest.mark.parametrize(("ends_in", "allowed"), [(31, True), (29, False)])
def test_cancellation_window_closes_30_minutes_before_end(
    buyer, seller_profile, make_sale, make_item, ends_in, allowed
):
    """Fin en 31 min: el límite fue hace -1 min (permitido). Fin en 29 min: cerró hace 1 min."""
    sale = make_sale(seller_profile, **active_sale_times(ends_in_minutes=ends_in))
    item = make_item(sale)
    reservation, _ = reserve(buyer, sale, [(item, 1)])

    if allowed:
        services.cancel_reservation_by_buyer(buyer, reservation.id)
        assert _stock(item) == 10
        return
    with pytest.raises(DomainError) as exc:
        services.cancel_reservation_by_buyer(buyer, reservation.id)
    error = exc.value
    assert (error.code, error.status_code) == ("CANCELLATION_WINDOW_CLOSED", 409)
    assert error.details["cancel_deadline_at"] == sale.ends_at - timedelta(minutes=30)
    reservation.refresh_from_db()
    assert reservation.status == ReservationStatus.CONFIRMED and _stock(item) == 9


def test_buyer_cannot_cancel_after_the_sale_ended(
    buyer, seller_profile, make_sale, make_item, make_reservation
):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=3),
        ends_at=now - timedelta(hours=1),
    )
    reservation = make_reservation(sale, buyer, [(make_item(sale), 1)])
    with pytest.raises(DomainError) as exc:
        services.cancel_reservation_by_buyer(buyer, reservation.id)
    assert exc.value.code == "CANCELLATION_WINDOW_CLOSED"


def test_buyer_cannot_cancel_someone_elses_reservation(buyer, other_buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    with pytest.raises(DomainError) as exc:
        services.cancel_reservation_by_buyer(other_buyer, reservation.id)
    assert (exc.value.code, exc.value.status_code) == ("NOT_FOUND", 404)
    assert _stock(brownie) == 9


def test_cancel_unknown_reservation_is_not_found(buyer):
    import uuid

    with pytest.raises(DomainError) as exc:
        services.cancel_reservation_by_buyer(buyer, uuid.uuid4())
    assert exc.value.code == "NOT_FOUND"


def test_cancelling_twice_is_a_conflict_and_restores_stock_once(buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 2)])
    services.cancel_reservation_by_buyer(buyer, reservation.id)
    with pytest.raises(DomainError) as exc:
        services.cancel_reservation_by_buyer(buyer, reservation.id)
    assert (exc.value.code, exc.value.status_code) == ("RESERVATION_NOT_CONFIRMED", 409)
    assert exc.value.details == {"status": ReservationStatus.CANCELLED_BY_BUYER}
    assert _stock(brownie) == 10


# --- Liberación por el vendedor --------------------------------------------------------------


@pytest.fixture
def releasable(buyer, active_sale, brownie):
    """Reserva en venta ACTIVE (empezó hace 1 h) creada hace 31 min: candado cumplido."""
    reservation, _ = reserve(buyer, active_sale, [(brownie, 2)])
    return backdate(reservation, minutes=31)


def test_seller_releases_reservation(
    seller_profile, buyer, releasable, brownie, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        released = services.release_reservation_by_seller(
            seller_profile, releasable.id, reason="  El comprador no llegó  "
        )

    assert released.status == ReservationStatus.CANCELLED_BY_SELLER
    assert released.cancellation_reason == "El comprador no llegó"
    assert released.cancelled_at is not None
    assert _stock(brownie) == 10 and _releases(seller_profile) == 1
    assert_stock_invariant(brownie)
    # 0 strikes: solo cambian la reserva y el contador; el comprador queda intacto.
    assert audit_actions_for(releasable.id) == ["RESERVATION_CREATED", "RESERVATION_RELEASED"]
    buyer.refresh_from_db()
    assert buyer.is_active
    assert len(callbacks) == 1
    message = mail.outbox[-1]
    assert message.to == [buyer.email] and "El comprador no llegó" in message.body


@pytest.mark.parametrize("reason", ["", "   ", "\n\t", None])
def test_release_requires_a_reason(seller_profile, releasable, brownie, reason):
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, releasable.id, reason=reason)
    assert (exc.value.code, exc.value.status_code) == ("RELEASE_REASON_REQUIRED", 400)
    releasable.refresh_from_db()
    assert releasable.status == ReservationStatus.CONFIRMED and _stock(brownie) == 8


def test_release_reason_has_a_max_length(seller_profile, releasable):
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, releasable.id, reason="x" * 501)
    assert exc.value.code == "VALIDATION_ERROR" and "reason" in exc.value.details


def test_release_is_locked_for_30_minutes_after_creation(
    seller_profile, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    reservation = backdate(reservation, minutes=29)
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, reservation.id, reason="Motivo")
    error = exc.value
    assert (error.code, error.status_code) == ("RELEASE_LOCK_ACTIVE", 409)
    assert error.details["release_available_at"] == reservation.created_at + timedelta(minutes=30)
    assert _releases(seller_profile) == 0 and _stock(brownie) == 9


@pytest.mark.parametrize(("started_minutes_ago", "allowed"), [(29, False), (31, True)])
def test_release_lock_counts_from_sale_start_for_early_reservations(
    seller_profile, buyer, make_sale, make_item, make_reservation, started_minutes_ago, allowed
):
    """Reserva hecha hace 2 h (en UPCOMING): el candado corre desde starts_at."""
    sale = make_sale(seller_profile, **active_sale_times(started_minutes_ago=started_minutes_ago))
    reservation = backdate(make_reservation(sale, buyer, [(make_item(sale), 1)]), minutes=120)

    if allowed:
        released = services.release_reservation_by_seller(
            seller_profile, reservation.id, reason="Motivo"
        )
        assert released.status == ReservationStatus.CANCELLED_BY_SELLER
        return
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, reservation.id, reason="Motivo")
    assert exc.value.code == "RELEASE_LOCK_ACTIVE"
    assert exc.value.details["release_available_at"] == sale.starts_at + timedelta(minutes=30)


@pytest.mark.parametrize(
    "times",
    [
        {"starts_at": 1, "ends_at": 3},  # UPCOMING
        {"starts_at": -3, "ends_at": -1},  # RECONCILING
        {"starts_at": -6, "ends_at": -3},  # CLOSED
    ],
    ids=["upcoming", "reconciling", "closed"],
)
def test_release_only_in_active_phase(
    seller_profile, buyer, make_sale, make_item, make_reservation, times
):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        **{key: now + timedelta(hours=value) for key, value in times.items()},
    )
    reservation = backdate(make_reservation(sale, buyer, [(make_item(sale), 1)]), minutes=600)
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, reservation.id, reason="Motivo")
    assert (exc.value.code, exc.value.status_code) == ("SALE_PHASE_INVALID", 409)
    assert _releases(seller_profile) == 0


def test_other_seller_cannot_release(other_seller_profile, releasable, brownie):
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(other_seller_profile, releasable.id, reason="X")
    assert (exc.value.code, exc.value.status_code) == ("NOT_FOUND", 404)
    assert _stock(brownie) == 8


def test_inactive_seller_cannot_release(seller_profile, releasable):
    SellerProfile.objects.filter(pk=seller_profile.pk).update(is_active=False)
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, releasable.id, reason="X")
    assert (exc.value.code, exc.value.status_code) == ("NOT_A_SELLER", 403)


def test_cannot_release_a_cancelled_reservation(seller_profile, buyer, releasable):
    services.cancel_reservation_by_buyer(buyer, releasable.id)
    with pytest.raises(DomainError) as exc:
        services.release_reservation_by_seller(seller_profile, releasable.id, reason="X")
    assert exc.value.code == "RESERVATION_NOT_CONFIRMED"
    assert _releases(seller_profile) == 0


# --- Invariante de stock a través de todas las operaciones ----------------------------------


def test_stock_invariant_holds_across_every_stock_operation(
    seller_profile, buyer, other_buyer, active_sale, brownie, cookie
):
    first, _ = reserve(buyer, active_sale, [(brownie, 3), (cookie, 2)])
    second, _ = reserve(other_buyer, active_sale, [(brownie, 4)])
    assert_stock_invariant(brownie, cookie)

    sales_services.adjust_sale_item_stock(seller_profile, active_sale.id, brownie.id, 5)
    sales_services.adjust_sale_item_stock(seller_profile, active_sale.id, cookie.id, -3)
    assert_stock_invariant(brownie, cookie)

    services.cancel_reservation_by_buyer(buyer, first.id)
    assert_stock_invariant(brownie, cookie)

    services.release_reservation_by_seller(
        seller_profile, backdate(second, minutes=31).id, reason="No llegó"
    )
    assert_stock_invariant(brownie, cookie)
    brownie.refresh_from_db()
    cookie.refresh_from_db()
    assert (brownie.initial_stock, brownie.available_stock) == (15, 15)
    assert (cookie.initial_stock, cookie.available_stock) == (7, 7)
    assert set(Reservation.objects.values_list("status", flat=True)) == {
        ReservationStatus.CANCELLED_BY_BUYER,
        ReservationStatus.CANCELLED_BY_SELLER,
    }
