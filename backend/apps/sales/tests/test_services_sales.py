from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.sales import services
from apps.sales.models import PaymentMethod, SaleItem, SaleStatus, ScheduledSale


def _code(exc_info) -> str:
    return exc_info.value.code


def _payload(**overrides) -> dict:
    now = timezone.now()
    data = {
        "title": "Venta de brownies",
        "location_text": "Cafetería UISEK",
        "starts_at": now + timedelta(hours=1),
        "ends_at": now + timedelta(hours=3),
        "accepted_payment_methods": [PaymentMethod.CASH, PaymentMethod.TRANSFER],
    }
    data.update(overrides)
    return data


# --- create_sale -----------------------------------------------------------------------------


def test_create_sale_starts_as_draft_and_writes_audit(seller_profile, audit_actions):
    sale = services.create_sale(seller_profile, **_payload())
    assert sale.status == SaleStatus.DRAFT
    assert sale.seller == seller_profile
    assert audit_actions(sale.id) == ["SALE_CREATED"]


def test_create_sale_rejects_end_before_start(seller_profile):
    now = timezone.now()
    with pytest.raises(DomainError) as exc:
        services.create_sale(
            seller_profile, **_payload(starts_at=now + timedelta(hours=2), ends_at=now)
        )
    assert _code(exc) == "SALE_INVALID_SCHEDULE"
    assert not ScheduledSale.objects.exists()


@pytest.mark.parametrize("methods", [[], ["BITCOIN"], ["CASH", "CASH"], "CASH", None])
def test_create_sale_rejects_invalid_payment_methods(seller_profile, methods):
    with pytest.raises(DomainError) as exc:
        services.create_sale(seller_profile, **_payload(accepted_payment_methods=methods))
    assert _code(exc) == "VALIDATION_ERROR"
    assert "accepted_payment_methods" in exc.value.details


# --- update_sale -----------------------------------------------------------------------------


def test_update_sale_changes_fields_and_audits(seller_profile, make_sale, audit_actions):
    sale = make_sale(seller_profile)
    updated = services.update_sale(seller_profile, sale.id, title="Nuevo título")
    updated.refresh_from_db()
    assert updated.title == "Nuevo título"
    assert audit_actions(sale.id) == ["SALE_UPDATED"]


def test_update_sale_rejects_invalid_schedule_after_merge(seller_profile, make_sale):
    sale = make_sale(seller_profile)
    with pytest.raises(DomainError) as exc:
        services.update_sale(seller_profile, sale.id, ends_at=sale.starts_at)
    assert _code(exc) == "SALE_INVALID_SCHEDULE"
    sale.refresh_from_db()
    assert sale.ends_at > sale.starts_at


def test_update_sale_rejects_cancelled(seller_profile, make_sale):
    sale = make_sale(seller_profile, status=SaleStatus.CANCELLED)
    with pytest.raises(DomainError) as exc:
        services.update_sale(seller_profile, sale.id, title="x")
    assert _code(exc) == "SALE_PHASE_INVALID"


@pytest.mark.parametrize(
    ("starts_delta", "ends_delta"),
    [(-5, -4), (-3, -1)],  # CLOSED y RECONCILING (ventana de 2 h)
    ids=["cerrada", "en_conciliacion"],
)
def test_update_sale_rejects_reconciling_and_closed(
    seller_profile, make_sale, starts_delta, ends_delta
):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now + timedelta(hours=starts_delta),
        ends_at=now + timedelta(hours=ends_delta),
    )
    with pytest.raises(DomainError) as exc:
        services.update_sale(seller_profile, sale.id, title="x")
    assert _code(exc) == "SALE_PHASE_INVALID"


# --- publish_sale ----------------------------------------------------------------------------


def test_publish_sale_without_items_fails(seller_profile, make_sale):
    sale = make_sale(seller_profile)
    with pytest.raises(DomainError) as exc:
        services.publish_sale(seller_profile, sale.id)
    assert _code(exc) == "SALE_REQUIRES_ITEMS"
    sale.refresh_from_db()
    assert sale.status == SaleStatus.DRAFT


def test_publish_sale_ignores_inactive_items(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)
    make_item(sale, is_active=False)
    with pytest.raises(DomainError) as exc:
        services.publish_sale(seller_profile, sale.id)
    assert _code(exc) == "SALE_REQUIRES_ITEMS"


def test_publish_sale_with_end_in_the_past_fails(seller_profile, make_sale, make_item):
    now = timezone.now()
    sale = make_sale(
        seller_profile, starts_at=now - timedelta(hours=3), ends_at=now - timedelta(hours=1)
    )
    make_item(sale)
    with pytest.raises(DomainError) as exc:
        services.publish_sale(seller_profile, sale.id)
    assert _code(exc) == "SALE_INVALID_SCHEDULE"
    sale.refresh_from_db()
    assert sale.status == SaleStatus.DRAFT


def test_publish_sale_succeeds_and_audits(seller_profile, make_sale, make_item, audit_actions):
    sale = make_sale(seller_profile)
    make_item(sale)
    published = services.publish_sale(seller_profile, sale.id)
    assert published.status == SaleStatus.PUBLISHED
    assert audit_actions(sale.id) == ["SALE_PUBLISHED"]


def test_publish_sale_fails_if_seller_profile_was_deactivated(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)
    make_item(sale)
    # Como lo deja anonymize_user_account: perfil desactivado (la instancia en memoria no cambia).
    type(seller_profile).objects.filter(pk=seller_profile.pk).update(is_active=False)

    with pytest.raises(DomainError) as exc:
        services.publish_sale(seller_profile, sale.id)

    assert _code(exc) == "NOT_A_SELLER"
    assert exc.value.status_code == 403
    sale.refresh_from_db()
    assert sale.status == SaleStatus.DRAFT


def test_publish_sale_twice_fails(seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile)
    make_item(sale)
    services.publish_sale(seller_profile, sale.id)
    with pytest.raises(DomainError) as exc:
        services.publish_sale(seller_profile, sale.id)
    assert _code(exc) == "SALE_PHASE_INVALID"


# --- cancel_sale -----------------------------------------------------------------------------


def test_cancel_draft_sale(seller_profile, make_sale, audit_actions):
    sale = make_sale(seller_profile)
    cancelled = services.cancel_sale(
        sale.id, actor=seller_profile.user, seller_profile=seller_profile
    )
    assert cancelled.status == SaleStatus.CANCELLED
    assert audit_actions(sale.id) == ["SALE_CANCELLED"]


@pytest.mark.parametrize(
    ("starts_delta", "ends_delta"), [(1, 3), (-1, 1)], ids=["proxima", "activa"]
)
def test_cancel_published_sale_before_it_finishes(
    seller_profile, make_sale, starts_delta, ends_delta
):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now + timedelta(hours=starts_delta),
        ends_at=now + timedelta(hours=ends_delta),
    )
    cancelled = services.cancel_sale(
        sale.id, actor=seller_profile.user, seller_profile=seller_profile
    )
    assert cancelled.status == SaleStatus.CANCELLED


def test_cancel_sale_in_reconciling_fails(seller_profile, make_sale):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=3),
        ends_at=now - timedelta(hours=1),
    )
    with pytest.raises(DomainError) as exc:
        services.cancel_sale(sale.id, actor=seller_profile.user, seller_profile=seller_profile)
    assert _code(exc) == "SALE_PHASE_INVALID"


def test_cancel_sale_twice_fails(seller_profile, make_sale):
    sale = make_sale(seller_profile, status=SaleStatus.CANCELLED)
    with pytest.raises(DomainError) as exc:
        services.cancel_sale(sale.id, actor=seller_profile.user, seller_profile=seller_profile)
    assert _code(exc) == "SALE_PHASE_INVALID"


def test_cancel_sale_without_seller_profile_is_the_admin_path(
    seller_profile, make_sale, admin_user
):
    sale = make_sale(seller_profile)
    cancelled = services.cancel_sale(sale.id, actor=admin_user)
    assert cancelled.status == SaleStatus.CANCELLED


# --- duplicate_sale --------------------------------------------------------------------------


def test_duplicate_sale_clones_active_items_with_reset_stock(
    seller_profile, make_sale, make_item, audit_actions
):
    original = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    make_item(original, name="Activo", initial_stock=10, available_stock=3)
    make_item(original, name="Inactivo", is_active=False)

    clone = services.duplicate_sale(seller_profile, original.id)

    assert clone.id != original.id
    assert clone.cloned_from == original
    assert clone.status == SaleStatus.DRAFT
    items = list(SaleItem.objects.filter(sale=clone))
    assert [i.name for i in items] == ["Activo"]
    assert items[0].available_stock == items[0].initial_stock == 10
    assert audit_actions(clone.id) == ["SALE_DUPLICATED"]


def test_duplicate_sale_copies_image_fields(seller_profile, make_sale, make_item):
    original = make_sale(seller_profile)
    make_item(
        original,
        image_url="https://res.cloudinary.com/utrade-test/image/upload/v1/utrade/sales/a.jpg",
        image_public_id="utrade/sales/a",
    )
    clone = services.duplicate_sale(seller_profile, original.id)
    copied = SaleItem.objects.get(sale=clone)
    assert copied.image_public_id == "utrade/sales/a"
    assert copied.image_url.endswith("a.jpg")


# --- propiedad estricta ----------------------------------------------------------------------


@pytest.mark.parametrize(
    "action",
    [
        lambda s, sale: services.update_sale(s, sale.id, title="x"),
        lambda s, sale: services.publish_sale(s, sale.id),
        lambda s, sale: services.cancel_sale(sale.id, actor=s.user, seller_profile=s),
        lambda s, sale: services.duplicate_sale(s, sale.id),
    ],
    ids=["update", "publish", "cancel", "duplicate"],
)
def test_other_seller_cannot_touch_the_sale(
    seller_profile, other_seller_profile, make_sale, make_item, action
):
    sale = make_sale(seller_profile)
    make_item(sale)
    with pytest.raises(DomainError) as exc:
        action(other_seller_profile, sale)
    assert _code(exc) == "NOT_FOUND"
    assert exc.value.status_code == 404
    sale.refresh_from_db()
    assert sale.status == SaleStatus.DRAFT
