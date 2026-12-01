from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.sales import services
from apps.sales.models import SaleItem, SaleStatus

IMAGE_URL = "https://res.cloudinary.com/utrade-test/image/upload/v1/utrade/sales/foto.jpg"
IMAGE_ID = "utrade/sales/foto"


@pytest.fixture
def published_sale(seller_profile, make_sale):
    return make_sale(seller_profile, status=SaleStatus.PUBLISHED)


@pytest.fixture
def has_reservations(monkeypatch):
    """Simula reservas en las guardias de precio y borrado (con reservas reales se prueba en
    apps/reservations/tests/test_integration_sales.py)."""
    monkeypatch.setattr(services, "sale_item_has_reservations", lambda item: True)
    monkeypatch.setattr(services, "sale_item_has_any_reservation", lambda item: True)


def _code(exc_info) -> str:
    return exc_info.value.code


# --- create_sale_item ------------------------------------------------------------------------


def test_create_item_sets_available_equal_to_initial(seller_profile, make_sale, audit_actions):
    sale = make_sale(seller_profile)
    item = services.create_sale_item(
        seller_profile, sale.id, name="Brownie", unit_price=Decimal("1.50"), initial_stock=12
    )
    assert item.available_stock == item.initial_stock == 12
    assert item.display_order == 0
    assert audit_actions(item.id) == ["SALE_ITEM_CREATED"]


def test_create_item_assigns_next_display_order(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)
    make_item(sale, display_order=4)
    item = services.create_sale_item(
        seller_profile, sale.id, name="Otro", unit_price=Decimal("2.00"), initial_stock=1
    )
    assert item.display_order == 5


def test_create_item_accepts_our_cloudinary_asset(seller_profile, make_sale, cloudinary_config):
    sale = make_sale(seller_profile)
    item = services.create_sale_item(
        seller_profile,
        sale.id,
        name="Con foto",
        unit_price=Decimal("2.00"),
        initial_stock=3,
        image_url=IMAGE_URL,
        image_public_id=IMAGE_ID,
    )
    assert item.image_public_id == IMAGE_ID


def test_create_item_rejects_foreign_cloudinary_asset(seller_profile, make_sale, cloudinary_config):
    sale = make_sale(seller_profile)
    with pytest.raises(DomainError) as exc:
        services.create_sale_item(
            seller_profile,
            sale.id,
            name="Mala foto",
            unit_price=Decimal("2.00"),
            initial_stock=3,
            image_url="https://res.cloudinary.com/otro-cloud/image/upload/utrade/sales/foto.jpg",
            image_public_id=IMAGE_ID,
        )
    assert _code(exc) == "INVALID_MEDIA_ASSET"
    assert not SaleItem.objects.exists()


def test_create_item_in_finished_sale_fails(seller_profile, make_sale):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=5),
        ends_at=now - timedelta(hours=4),
    )
    with pytest.raises(DomainError) as exc:
        services.create_sale_item(
            seller_profile, sale.id, name="x", unit_price=Decimal("1.00"), initial_stock=1
        )
    assert _code(exc) == "SALE_PHASE_INVALID"


# --- update_sale_item ------------------------------------------------------------------------


def test_update_item_in_draft_can_change_initial_stock(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)
    item = make_item(sale, initial_stock=10, available_stock=10)
    updated = services.update_sale_item(seller_profile, sale.id, item.id, initial_stock=20)
    assert updated.initial_stock == updated.available_stock == 20


@pytest.mark.parametrize("field", ["initial_stock", "available_stock"])
def test_update_item_in_published_sale_blocks_direct_stock_edit(
    seller_profile, published_sale, make_item, field
):
    item = make_item(published_sale)
    with pytest.raises(DomainError) as exc:
        services.update_sale_item(seller_profile, published_sale.id, item.id, **{field: 99})
    assert _code(exc) == "STOCK_EDIT_REQUIRES_DELTA"
    item.refresh_from_db()
    assert (item.initial_stock, item.available_stock) == (10, 10)


def test_update_item_price_blocked_when_it_has_reservations(
    seller_profile, published_sale, make_item, has_reservations
):
    item = make_item(published_sale)
    with pytest.raises(DomainError) as exc:
        services.update_sale_item(
            seller_profile, published_sale.id, item.id, unit_price=Decimal("9.99")
        )
    assert _code(exc) == "ITEM_HAS_RESERVATIONS"


def test_update_item_other_fields_allowed_even_with_reservations(
    seller_profile, published_sale, make_item, has_reservations
):
    item = make_item(published_sale)
    updated = services.update_sale_item(
        seller_profile, published_sale.id, item.id, name="Nuevo nombre", unit_price=item.unit_price
    )
    assert updated.name == "Nuevo nombre"


def test_update_item_price_allowed_without_reservations(seller_profile, published_sale, make_item):
    item = make_item(published_sale)
    updated = services.update_sale_item(
        seller_profile, published_sale.id, item.id, unit_price=Decimal("3.00")
    )
    assert updated.unit_price == Decimal("3.00")


def test_deactivating_last_active_item_of_published_sale_fails(
    seller_profile, published_sale, make_item
):
    item = make_item(published_sale)
    with pytest.raises(DomainError) as exc:
        services.update_sale_item(seller_profile, published_sale.id, item.id, is_active=False)
    assert _code(exc) == "SALE_REQUIRES_ITEMS"


def test_update_item_rejects_bad_image(seller_profile, make_sale, make_item, cloudinary_config):
    sale = make_sale(seller_profile)
    item = make_item(sale)
    with pytest.raises(DomainError) as exc:
        services.update_sale_item(
            seller_profile, sale.id, item.id, image_url="https://evil.example/a.jpg"
        )
    assert _code(exc) == "INVALID_MEDIA_ASSET"


def test_update_item_of_another_sale_is_not_found(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)
    other_sale = make_sale(seller_profile)
    item = make_item(other_sale)
    with pytest.raises(DomainError) as exc:
        services.update_sale_item(seller_profile, sale.id, item.id, name="x")
    assert _code(exc) == "NOT_FOUND"


# --- delete_sale_item ------------------------------------------------------------------------


def test_delete_item_in_draft(seller_profile, make_sale, make_item, audit_actions):
    sale = make_sale(seller_profile)
    item = make_item(sale)
    item_id = item.id
    services.delete_sale_item(seller_profile, sale.id, item_id)
    assert not SaleItem.objects.filter(pk=item_id).exists()
    assert audit_actions(item_id) == ["SALE_ITEM_DELETED"]


def test_delete_item_blocked_when_it_has_reservations(
    seller_profile, make_sale, make_item, has_reservations
):
    sale = make_sale(seller_profile)
    item = make_item(sale)
    with pytest.raises(DomainError) as exc:
        services.delete_sale_item(seller_profile, sale.id, item.id)
    assert _code(exc) == "ITEM_HAS_RESERVATIONS"
    assert SaleItem.objects.filter(pk=item.id).exists()


def test_delete_last_active_item_of_published_sale_fails(seller_profile, published_sale, make_item):
    item = make_item(published_sale)
    with pytest.raises(DomainError) as exc:
        services.delete_sale_item(seller_profile, published_sale.id, item.id)
    assert _code(exc) == "SALE_REQUIRES_ITEMS"


def test_delete_item_of_published_sale_works_with_another_active_item(
    seller_profile, published_sale, make_item
):
    make_item(published_sale, name="Uno")
    second = make_item(published_sale, name="Dos")
    services.delete_sale_item(seller_profile, published_sale.id, second.id)
    assert SaleItem.objects.filter(sale=published_sale).count() == 1


def test_other_seller_cannot_modify_items(
    seller_profile, other_seller_profile, make_sale, make_item
):
    sale = make_sale(seller_profile)
    item = make_item(sale)
    with pytest.raises(DomainError) as exc:
        services.update_sale_item(other_seller_profile, sale.id, item.id, name="x")
    assert _code(exc) == "NOT_FOUND"
    with pytest.raises(DomainError) as exc:
        services.delete_sale_item(other_seller_profile, sale.id, item.id)
    assert _code(exc) == "NOT_FOUND"
    with pytest.raises(DomainError) as exc:
        services.create_sale_item(
            other_seller_profile,
            sale.id,
            name="x",
            unit_price=Decimal("1.00"),
            initial_stock=1,
        )
    assert _code(exc) == "NOT_FOUND"
