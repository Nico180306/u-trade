"""Integración con sales: cancel_sale cancela reservas y las guardias de ítems usan reservas reales
(sin monkeypatch)."""

from decimal import Decimal

import pytest
from django.core import mail
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.reservations.models import SALE_CANCELLED_REASON, Reservation, ReservationStatus
from apps.reservations.tests.conftest import assert_stock_invariant, audit_actions_for, reserve
from apps.sales import services as sales_services
from apps.sales.models import SaleItem, SaleStatus
from apps.sales.selectors import sale_item_has_any_reservation, sale_item_has_reservations

pytestmark = pytest.mark.django_db


def _status(reservation) -> str:
    return Reservation.objects.values_list("status", flat=True).get(pk=reservation.pk)


# --- cancel_sale -----------------------------------------------------------------------------


@pytest.mark.parametrize("by", ["seller", "admin"])
def test_cancel_sale_cancels_confirmed_reservations(
    by,
    admin_user,
    seller_profile,
    buyer,
    other_buyer,
    active_sale,
    brownie,
    cookie,
    make_reservation,
    django_capture_on_commit_callbacks,
):
    first, _ = reserve(buyer, active_sale, [(brownie, 2), (cookie, 1)])
    second, _ = reserve(other_buyer, active_sale, [(brownie, 1)])
    delivered = make_reservation(
        active_sale,
        other_buyer,
        [(cookie, 2)],
        status=ReservationStatus.DELIVERED,
        delivered_at=timezone.now(),
    )
    mail.outbox.clear()
    actor = seller_profile.user if by == "seller" else admin_user
    profile = seller_profile if by == "seller" else None

    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        sale = sales_services.cancel_sale(active_sale.id, actor=actor, seller_profile=profile)
        assert mail.outbox == []  # nada sale antes del commit

    assert sale.status == SaleStatus.CANCELLED
    for reservation in (first, second):
        reservation.refresh_from_db()
        assert reservation.status == ReservationStatus.CANCELLED_BY_SELLER
        assert reservation.cancellation_reason == SALE_CANCELLED_REASON
        assert audit_actions_for(reservation.id)[-1] == "RESERVATION_CANCELLED_BY_SALE"
    assert _status(delivered) == ReservationStatus.DELIVERED
    brownie.refresh_from_db()
    cookie.refresh_from_db()
    assert (brownie.available_stock, cookie.available_stock) == (10, 8)  # la entrega no vuelve
    assert_stock_invariant(brownie, cookie)
    assert audit_actions_for(active_sale.id) == ["SALE_CANCELLED"]

    for callback in callbacks:
        callback()
    assert sorted(m.to[0] for m in mail.outbox) == sorted([buyer.email, other_buyer.email])


def test_cancel_draft_without_reservations_still_works(seller_profile, make_sale):
    draft = make_sale(seller_profile)
    sale = sales_services.cancel_sale(
        draft.id, actor=seller_profile.user, seller_profile=seller_profile
    )
    assert sale.status == SaleStatus.CANCELLED


def test_failed_cancel_sale_leaves_reservations_untouched(
    seller_profile, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    sales_services.cancel_sale(
        active_sale.id, actor=seller_profile.user, seller_profile=seller_profile
    )
    with pytest.raises(DomainError) as exc:
        sales_services.cancel_sale(
            active_sale.id, actor=seller_profile.user, seller_profile=seller_profile
        )
    assert exc.value.code == "SALE_PHASE_INVALID"
    assert _status(reservation) == ReservationStatus.CANCELLED_BY_SELLER


def test_other_seller_cannot_cancel_and_reservations_stay(
    other_seller_profile, buyer, active_sale, brownie
):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    with pytest.raises(DomainError) as exc:
        sales_services.cancel_sale(
            active_sale.id, actor=other_seller_profile.user, seller_profile=other_seller_profile
        )
    assert exc.value.code == "NOT_FOUND"
    assert _status(reservation) == ReservationStatus.CONFIRMED


# --- Selectores con reservas reales ----------------------------------------------------------


def test_item_selectors_without_reservations(brownie):
    assert sale_item_has_reservations(brownie) is False
    assert sale_item_has_any_reservation(brownie) is False


@pytest.mark.parametrize(
    ("status", "blocks_price"),
    [
        (ReservationStatus.CONFIRMED, True),
        (ReservationStatus.DELIVERED, True),
        (ReservationStatus.CANCELLED_BY_BUYER, False),
        (ReservationStatus.CANCELLED_BY_SELLER, False),
        (ReservationStatus.NO_SHOW, False),
    ],
)
def test_item_selectors_by_reservation_status(
    buyer, active_sale, brownie, make_reservation, status, blocks_price
):
    extra = {}
    if status == ReservationStatus.DELIVERED:
        extra["delivered_at"] = timezone.now()
    if status in (ReservationStatus.CANCELLED_BY_BUYER, ReservationStatus.CANCELLED_BY_SELLER):
        extra["cancelled_at"] = timezone.now()
    if status == ReservationStatus.CANCELLED_BY_SELLER:
        extra["cancellation_reason"] = "Motivo"
    make_reservation(active_sale, buyer, [(brownie, 1)], status=status, **extra)

    assert sale_item_has_reservations(brownie) is blocks_price
    assert sale_item_has_any_reservation(brownie) is True


# --- Guardias de ítems con reservas reales ---------------------------------------------------


def test_price_change_blocked_by_a_confirmed_reservation(
    seller_profile, buyer, active_sale, brownie
):
    reserve(buyer, active_sale, [(brownie, 1)])
    with pytest.raises(DomainError) as exc:
        sales_services.update_sale_item(
            seller_profile, active_sale.id, brownie.id, unit_price=Decimal("2.00")
        )
    assert (exc.value.code, exc.value.status_code) == ("ITEM_HAS_RESERVATIONS", 409)


def test_price_change_allowed_when_only_cancelled_reservations_exist(
    seller_profile, buyer, active_sale, brownie
):
    from apps.reservations import services

    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    services.cancel_reservation_by_buyer(buyer, reservation.id)
    item = sales_services.update_sale_item(
        seller_profile, active_sale.id, brownie.id, unit_price=Decimal("2.00")
    )
    assert item.unit_price == Decimal("2.00")
    reservation.refresh_from_db()
    assert reservation.items.get().unit_price_snapshot == Decimal("1.50")  # snapshot intacto


@pytest.mark.parametrize("cancelled", [False, True], ids=["confirmed", "only-cancelled"])
def test_delete_item_blocked_by_any_reservation(
    seller_profile, buyer, active_sale, brownie, cookie, cancelled
):
    from apps.reservations import services

    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    if cancelled:
        services.cancel_reservation_by_buyer(buyer, reservation.id)

    with pytest.raises(DomainError) as exc:  # 409, nunca ProtectedError (500)
        sales_services.delete_sale_item(seller_profile, active_sale.id, brownie.id)
    assert (exc.value.code, exc.value.status_code) == ("ITEM_HAS_RESERVATIONS", 409)
    assert SaleItem.objects.filter(pk=brownie.pk).exists()
    assert SaleItem.objects.filter(pk=cookie.pk).exists()


def test_delete_item_without_reservations_still_works(seller_profile, active_sale, brownie, cookie):
    sales_services.delete_sale_item(seller_profile, active_sale.id, cookie.id)
    assert not SaleItem.objects.filter(pk=cookie.pk).exists()
