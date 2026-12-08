from datetime import UTC, datetime, timedelta

import pytest
from django.utils import timezone

from apps.sales.models import SalePhase, SaleStatus, ScheduledSale
from apps.sales.selectors import (
    get_sale_item,
    get_seller_sale,
    list_sale_items,
    list_seller_sales,
    sale_item_has_reservations,
    sale_phase,
    seller_has_blocking_published_sales,
)

STARTS = datetime(2026, 12, 1, 15, 0, tzinfo=UTC)
ENDS = datetime(2026, 12, 1, 18, 0, tzinfo=UTC)
ONE_SECOND = timedelta(seconds=1)


def _sale(status: str = SaleStatus.PUBLISHED) -> ScheduledSale:
    """Venta sin guardar: sale_phase es una función pura y no necesita base de datos."""
    return ScheduledSale(starts_at=STARTS, ends_at=ENDS, status=status)


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        (STARTS - ONE_SECOND, SalePhase.UPCOMING),
        (STARTS, SalePhase.ACTIVE),
        (ENDS - ONE_SECOND, SalePhase.ACTIVE),
        (ENDS, SalePhase.RECONCILING),
        (ENDS + timedelta(hours=2) - ONE_SECOND, SalePhase.RECONCILING),
        (ENDS + timedelta(hours=2), SalePhase.CLOSED),
        (ENDS + timedelta(hours=2) + ONE_SECOND, SalePhase.CLOSED),
    ],
    ids=[
        "1s_antes_de_starts_at",
        "exacto_starts_at",
        "1s_antes_de_ends_at",
        "exacto_ends_at",
        "1s_antes_de_conciliacion",
        "exacto_ends_at_mas_2h",
        "1s_despues_de_conciliacion",
    ],
)
def test_sale_phase_boundaries(now, expected):
    assert sale_phase(_sale(), now) == expected


@pytest.mark.parametrize("status", [SaleStatus.DRAFT, SaleStatus.CANCELLED])
def test_sale_phase_is_none_when_not_published(status):
    assert sale_phase(_sale(status), STARTS + ONE_SECOND) is None


def test_sale_phase_uses_current_time_when_now_is_omitted():
    now = timezone.now()
    sale = ScheduledSale(
        starts_at=now - timedelta(hours=1),
        ends_at=now + timedelta(hours=1),
        status=SaleStatus.PUBLISHED,
    )
    assert sale_phase(sale) == SalePhase.ACTIVE


def test_sale_phase_does_not_touch_the_database(db, django_assert_num_queries):
    with django_assert_num_queries(0):
        sale_phase(_sale(), STARTS)


def test_sale_item_has_reservations_is_false_for_now(seller_profile, make_sale, make_item):
    assert sale_item_has_reservations(make_item(make_sale(seller_profile))) is False


def _published(make_sale, seller, *, starts_delta: timedelta, ends_delta: timedelta):
    now = timezone.now()
    return make_sale(
        seller,
        status=SaleStatus.PUBLISHED,
        starts_at=now + starts_delta,
        ends_at=now + ends_delta,
    )


def test_blocking_sales_false_without_sales(seller_profile):
    assert seller_has_blocking_published_sales(seller_profile.user) is False


def test_blocking_sales_ignores_draft_and_cancelled(seller_profile, make_sale):
    make_sale(seller_profile, status=SaleStatus.DRAFT)
    make_sale(seller_profile, status=SaleStatus.CANCELLED)
    assert seller_has_blocking_published_sales(seller_profile.user) is False


@pytest.mark.parametrize(
    ("starts_delta", "ends_delta"),
    [
        (timedelta(hours=1), timedelta(hours=3)),  # UPCOMING
        (timedelta(hours=-1), timedelta(hours=1)),  # ACTIVE
        (timedelta(hours=-3), timedelta(minutes=-60)),  # RECONCILING
    ],
    ids=["upcoming", "active", "reconciling"],
)
def test_blocking_sales_true_in_open_phases(seller_profile, make_sale, starts_delta, ends_delta):
    _published(make_sale, seller_profile, starts_delta=starts_delta, ends_delta=ends_delta)
    assert seller_has_blocking_published_sales(seller_profile.user) is True


def test_blocking_sales_false_when_closed(seller_profile, make_sale):
    _published(
        make_sale,
        seller_profile,
        starts_delta=timedelta(hours=-6),
        ends_delta=timedelta(hours=-2, minutes=-1),
    )
    assert seller_has_blocking_published_sales(seller_profile.user) is False


def test_blocking_sales_only_counts_own_sales(seller_profile, other_seller_profile, make_sale):
    _published(
        make_sale,
        other_seller_profile,
        starts_delta=timedelta(hours=1),
        ends_delta=timedelta(hours=3),
    )
    assert seller_has_blocking_published_sales(seller_profile.user) is False


def test_get_seller_sale_enforces_ownership(seller_profile, other_seller_profile, make_sale):
    sale = make_sale(seller_profile)
    assert get_seller_sale(seller_profile, sale.id) == sale
    assert get_seller_sale(other_seller_profile, sale.id) is None


def test_get_sale_item_enforces_ownership(
    seller_profile, other_seller_profile, make_sale, make_item
):
    sale = make_sale(seller_profile)
    item = make_item(sale)
    assert get_sale_item(seller_profile, sale.id, item.id) == item
    assert get_sale_item(other_seller_profile, sale.id, item.id) is None
    assert list(list_sale_items(other_seller_profile, sale.id)) == []


def test_list_seller_sales_has_no_n_plus_one(
    seller_profile, other_seller_profile, make_sale, make_item, django_assert_num_queries
):
    for index in range(3):
        sale = make_sale(seller_profile, title=f"Venta {index}")
        make_item(sale, name="A", display_order=2)
        make_item(sale, name="B", display_order=1)
    make_sale(other_seller_profile, title="Ajena")

    with django_assert_num_queries(2):  # ventas (+seller) y ítems precargados
        sales = list(list_seller_sales(seller_profile))
        for sale in sales:
            assert [item.name for item in sale.items.all()] == ["B", "A"]
            assert sale.seller.venture_name

    assert len(sales) == 3
    assert all(sale.seller_id == seller_profile.id for sale in sales)


def test_list_seller_sales_can_filter_by_status(seller_profile, make_sale):
    make_sale(seller_profile, status=SaleStatus.DRAFT)
    make_sale(seller_profile, status=SaleStatus.CANCELLED)
    drafts = list(list_seller_sales(seller_profile, status=SaleStatus.DRAFT))
    assert len(drafts) == 1
