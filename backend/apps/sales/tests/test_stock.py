import threading
from datetime import timedelta

import pytest
from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.sales import services
from apps.sales.models import SaleItem, SaleStatus
from apps.sales.tests.conftest import _make_seller


@pytest.fixture
def stock_item(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    return make_item(sale, initial_stock=10, available_stock=10)


def _adjust(seller_profile, item, delta):
    return services.adjust_sale_item_stock(seller_profile, item.sale_id, item.id, delta)


def test_positive_delta_increases_both_stocks(seller_profile, stock_item, audit_actions):
    item = _adjust(seller_profile, stock_item, 5)
    assert (item.initial_stock, item.available_stock) == (15, 15)
    assert audit_actions(item.id) == ["SALE_ITEM_STOCK_ADJUSTED"]


def test_negative_delta_decreases_both_stocks(seller_profile, stock_item):
    item = _adjust(seller_profile, stock_item, -4)
    assert (item.initial_stock, item.available_stock) == (6, 6)


def test_negative_delta_can_leave_available_at_zero_when_initial_stays_valid(
    seller_profile, make_sale, make_item
):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    item = make_item(sale, initial_stock=10, available_stock=2)
    updated = _adjust(seller_profile, item, -2)
    assert (updated.initial_stock, updated.available_stock) == (8, 0)


def test_delta_below_available_stock_is_rejected(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    item = make_item(sale, initial_stock=10, available_stock=2)
    with pytest.raises(DomainError) as exc:
        _adjust(seller_profile, item, -3)
    assert exc.value.code == "INSUFFICIENT_STOCK"
    item.refresh_from_db()
    assert (item.initial_stock, item.available_stock) == (10, 2)


def test_delta_that_leaves_initial_below_one_is_rejected(seller_profile, stock_item):
    with pytest.raises(DomainError) as exc:
        _adjust(seller_profile, stock_item, -10)
    assert exc.value.code == "INVALID_STOCK_ADJUSTMENT"
    stock_item.refresh_from_db()
    assert stock_item.initial_stock == 10


@pytest.mark.parametrize("delta", [0, 1.5, "3", True])
def test_delta_must_be_a_nonzero_integer(seller_profile, stock_item, delta):
    with pytest.raises(DomainError) as exc:
        _adjust(seller_profile, stock_item, delta)
    assert exc.value.code == "INVALID_STOCK_ADJUSTMENT"


def test_adjust_requires_published_sale(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)  # DRAFT
    item = make_item(sale)
    with pytest.raises(DomainError) as exc:
        _adjust(seller_profile, item, 1)
    assert exc.value.code == "SALE_PHASE_INVALID"


def test_adjust_rejected_after_the_sale_ends(seller_profile, make_sale, make_item):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=3),
        ends_at=now - timedelta(hours=1),  # RECONCILING
    )
    item = make_item(sale)
    with pytest.raises(DomainError) as exc:
        _adjust(seller_profile, item, 1)
    assert exc.value.code == "SALE_PHASE_INVALID"


def test_other_seller_cannot_adjust_stock(seller_profile, other_seller_profile, stock_item):
    with pytest.raises(DomainError) as exc:
        _adjust(other_seller_profile, stock_item, 1)
    assert exc.value.code == "NOT_FOUND"
    stock_item.refresh_from_db()
    assert stock_item.initial_stock == 10


class ConcurrentStockAdjustmentTests(TransactionTestCase):
    """Dos hilos reales contra PostgreSQL: FOR UPDATE + F() serializan los ajustes."""

    def setUp(self):
        from apps.sales.models import PaymentMethod, ScheduledSale

        self.seller = _make_seller("conc@example.com", "Concurrencia")
        now = timezone.now()
        self.sale = ScheduledSale.objects.create(
            seller=self.seller,
            title="Venta",
            location_text="Cafetería",
            starts_at=now + timedelta(hours=1),
            ends_at=now + timedelta(hours=3),
            accepted_payment_methods=[PaymentMethod.CASH],
            status=SaleStatus.PUBLISHED,
        )
        self.item = SaleItem.objects.create(
            sale=self.sale, name="Brownie", unit_price="1.00", initial_stock=10, available_stock=10
        )

    def _run_two(self, delta_a, delta_b):
        barrier = threading.Barrier(2)
        results = {}

        def worker(name, delta):
            try:
                barrier.wait(timeout=10)
                services.adjust_sale_item_stock(self.seller, self.sale.id, self.item.id, delta)
                results[name] = "ok"
            except DomainError as exc:
                results[name] = exc.code
            finally:
                connection.close()

        threads = [
            threading.Thread(target=worker, args=("a", delta_a)),
            threading.Thread(target=worker, args=("b", delta_b)),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=30)
            assert not thread.is_alive(), "El hilo no terminó: posible bloqueo"
        self.item.refresh_from_db()
        return results

    def test_two_simultaneous_decrements_are_both_applied(self):
        results = self._run_two(-3, -4)
        assert results == {"a": "ok", "b": "ok"}
        assert (self.item.initial_stock, self.item.available_stock) == (3, 3)

    def test_two_simultaneous_increments_are_both_applied(self):
        results = self._run_two(5, 7)
        assert results == {"a": "ok", "b": "ok"}
        assert (self.item.initial_stock, self.item.available_stock) == (22, 22)

    def test_only_one_of_two_oversized_decrements_wins(self):
        results = self._run_two(-6, -6)
        assert sorted(results.values()) == ["INSUFFICIENT_STOCK", "ok"]
        assert (self.item.initial_stock, self.item.available_stock) == (4, 4)
