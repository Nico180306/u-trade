from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.sales.models import SaleItem, SaleStatus, ScheduledSale


def test_new_sale_defaults_to_draft(seller_profile, make_sale):
    sale = make_sale(seller_profile)
    assert sale.status == SaleStatus.DRAFT


def test_phase_is_never_persisted():
    """Regla 5: las fases se derivan con sale_phase(); ningún campo las guarda."""
    field_names = {field.name for field in ScheduledSale._meta.get_fields()}
    assert "phase" not in field_names
    assert not any("phase" in name for name in field_names)


def test_sale_must_end_after_it_starts(seller_profile, make_sale):
    now_sale = make_sale(seller_profile)
    with pytest.raises(IntegrityError), transaction.atomic():
        make_sale(seller_profile, starts_at=now_sale.ends_at, ends_at=now_sale.starts_at)


def test_sale_with_equal_start_and_end_is_rejected(seller_profile, make_sale):
    base = make_sale(seller_profile)
    with pytest.raises(IntegrityError), transaction.atomic():
        make_sale(seller_profile, starts_at=base.starts_at, ends_at=base.starts_at)


@pytest.mark.parametrize(
    "overrides",
    [
        {"unit_price": Decimal("0.00")},
        {"unit_price": Decimal("-1.00")},
        {"initial_stock": 0, "available_stock": 0},
        {"available_stock": -1},
        {"available_stock": 11},
        {"max_per_buyer": 0},
    ],
    ids=[
        "precio_cero",
        "precio_negativo",
        "stock_inicial_cero",
        "stock_disponible_negativo",
        "disponible_mayor_que_inicial",
        "max_por_comprador_cero",
    ],
)
def test_item_check_constraints_reject_invalid_rows(
    seller_profile, make_sale, make_item, overrides
):
    sale = make_sale(seller_profile)
    with pytest.raises(IntegrityError), transaction.atomic():
        make_item(sale, **overrides)


def test_valid_item_is_accepted(seller_profile, make_sale, make_item):
    item = make_item(make_sale(seller_profile))
    assert isinstance(item, SaleItem)
    assert item.max_per_buyer == 5
    assert item.is_active is True
