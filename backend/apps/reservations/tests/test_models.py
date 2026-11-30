"""Constraints de Reservation/ReservationItem y Django Admin de solo lectura."""

import uuid
from decimal import Decimal

import pytest
from django.contrib.admin.sites import site
from django.db import IntegrityError, transaction
from django.test import RequestFactory
from django.utils import timezone

from apps.reservations.admin import (
    ReservationAdmin,
    ReservationItemAdmin,
    ReservationItemInline,
)
from apps.reservations.models import (
    CANCELLED_STATUSES,
    Reservation,
    ReservationItem,
    ReservationStatus,
)
from apps.sales.models import SaleStatus

pytestmark = pytest.mark.django_db


@pytest.fixture
def item(published_sale, make_item):
    return make_item(published_sale)


def _constraint_violated(exc_info, name: str) -> bool:
    return exc_info.value.__cause__.diag.constraint_name == name


# --- Defaults --------------------------------------------------------------------------------


def test_reservation_defaults(published_sale, buyer, item, make_reservation):
    reservation = make_reservation(published_sale, buyer, [(item, 2)])
    assert reservation.status == ReservationStatus.CONFIRMED
    assert isinstance(reservation.qr_nonce, uuid.UUID)
    assert reservation.cancellation_reason == ""
    assert reservation.delivered_at is None and reservation.cancelled_at is None
    assert reservation.total_amount_snapshot == Decimal("3.00")
    assert list(published_sale.reservations.all()) == [reservation]
    assert item.reservation_items.count() == 1


def test_qr_nonce_is_unique_per_reservation(published_sale, buyer, item, make_reservation):
    first = make_reservation(published_sale, buyer, [(item, 1)], public_code="UT-AAAAAA")
    second = make_reservation(published_sale, buyer, [(item, 1)], public_code="UT-BBBBBB")
    assert first.qr_nonce != second.qr_nonce


# --- Reservation constraints -----------------------------------------------------------------


def test_client_request_id_is_unique_per_buyer(published_sale, buyer, item, make_reservation):
    request_id = uuid.uuid4()
    make_reservation(published_sale, buyer, [(item, 1)], client_request_id=request_id)
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        make_reservation(
            published_sale,
            buyer,
            [(item, 1)],
            client_request_id=request_id,
            public_code="UT-ZZZZZZ",
        )
    assert _constraint_violated(exc, "unique_reservation_request_per_buyer")


def test_same_client_request_id_allowed_for_different_buyers(
    published_sale, buyer, other_buyer, item, make_reservation
):
    request_id = uuid.uuid4()
    make_reservation(published_sale, buyer, [(item, 1)], client_request_id=request_id)
    make_reservation(
        published_sale,
        other_buyer,
        [(item, 1)],
        client_request_id=request_id,
        public_code="UT-ZZZZZZ",
    )
    assert Reservation.objects.filter(client_request_id=request_id).count() == 2


def test_public_code_is_unique_per_sale(published_sale, buyer, other_buyer, item, make_reservation):
    make_reservation(published_sale, buyer, [(item, 1)], public_code="UT-K9P2MX")
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        make_reservation(published_sale, other_buyer, [(item, 1)], public_code="UT-K9P2MX")
    assert _constraint_violated(exc, "unique_reservation_public_code_per_sale")


def test_same_public_code_allowed_in_different_sales(
    seller_profile, published_sale, buyer, make_sale, make_item, make_reservation
):
    other_sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    make_reservation(
        published_sale, buyer, [(make_item(published_sale), 1)], public_code="UT-K9P2MX"
    )
    make_reservation(other_sale, buyer, [(make_item(other_sale), 1)], public_code="UT-K9P2MX")
    assert Reservation.objects.filter(public_code="UT-K9P2MX").count() == 2


@pytest.mark.parametrize("total", [Decimal("0"), Decimal("-1.00")])
def test_total_amount_must_be_positive(published_sale, buyer, total):
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        Reservation.objects.create(
            sale=published_sale,
            buyer=buyer,
            client_request_id=uuid.uuid4(),
            public_code="UT-ABCDEF",
            total_amount_snapshot=total,
        )
    assert _constraint_violated(exc, "reservation_total_positive")


# --- Coherencia de estado --------------------------------------------------------------------

S = ReservationStatus


def _raw_reservation(sale, buyer, **fields) -> Reservation:
    data = {
        "client_request_id": uuid.uuid4(),
        "public_code": f"UT-{uuid.uuid4().hex[:6].upper()}",
        "total_amount_snapshot": Decimal("1.50"),
    }
    data.update(fields)
    return Reservation.objects.create(sale=sale, buyer=buyer, **data)


def _assert_rejected(sale, buyer, constraint: str, **fields) -> None:
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        _raw_reservation(sale, buyer, **fields)
    assert _constraint_violated(exc, constraint)


def test_status_outside_enum_is_rejected(published_sale, buyer):
    _assert_rejected(published_sale, buyer, "reservation_status_valid", status="RELEASED")


# Combinación coherente de cada estado: las que producirán los servicios legítimos.
_NOW = object()  # marcador: se reemplaza por timezone.now() en el test


@pytest.mark.parametrize(
    "fields",
    [
        {"status": S.CONFIRMED},
        {"status": S.NO_SHOW},
        {"status": S.DELIVERED, "delivered_at": _NOW},
        {"status": S.CANCELLED_BY_BUYER, "cancelled_at": _NOW},
        {"status": S.CANCELLED_BY_BUYER, "cancelled_at": _NOW, "cancellation_reason": ""},
        {
            "status": S.CANCELLED_BY_BUYER,
            "cancelled_at": _NOW,
            "cancellation_reason": "ACCOUNT_DELETED",
        },
        {
            "status": S.CANCELLED_BY_SELLER,
            "cancelled_at": _NOW,
            "cancellation_reason": "Me quedé sin producto",
        },
        {"status": S.CANCELLED_BY_SELLER, "cancelled_at": _NOW, "cancellation_reason": "SALE"},
    ],
    ids=lambda f: f["status"] + ("+reason" if f.get("cancellation_reason") else ""),
)
def test_coherent_status_combinations_are_accepted(published_sale, buyer, fields):
    now = timezone.now()
    resolved = {key: now if value is _NOW else value for key, value in fields.items()}
    reservation = _raw_reservation(published_sale, buyer, **resolved)
    assert Reservation.objects.filter(pk=reservation.pk, status=fields["status"]).exists()


@pytest.mark.parametrize(
    ("constraint", "fields"),
    [
        # cancelled_at <-> CANCELLED_BY_*
        ("reservation_cancelled_at_consistent", {"status": S.CANCELLED_BY_BUYER}),
        (
            "reservation_cancelled_at_consistent",
            {"status": S.CANCELLED_BY_SELLER, "cancellation_reason": "Motivo"},
        ),
        ("reservation_cancelled_at_consistent", {"status": S.CONFIRMED, "cancelled_at": _NOW}),
        ("reservation_cancelled_at_consistent", {"status": S.NO_SHOW, "cancelled_at": _NOW}),
        (
            "reservation_cancelled_at_consistent",
            {"status": S.DELIVERED, "delivered_at": _NOW, "cancelled_at": _NOW},
        ),
        # delivered_at <-> DELIVERED
        ("reservation_delivered_at_consistent", {"status": S.DELIVERED}),
        ("reservation_delivered_at_consistent", {"status": S.CONFIRMED, "delivered_at": _NOW}),
        ("reservation_delivered_at_consistent", {"status": S.NO_SHOW, "delivered_at": _NOW}),
        (
            "reservation_delivered_at_consistent",
            {"status": S.CANCELLED_BY_BUYER, "cancelled_at": _NOW, "delivered_at": _NOW},
        ),
        # CANCELLED_BY_SELLER exige motivo no vacío (ni solo espacios)
        (
            "reservation_seller_cancel_has_reason",
            {"status": S.CANCELLED_BY_SELLER, "cancelled_at": _NOW},
        ),
        (
            "reservation_seller_cancel_has_reason",
            {"status": S.CANCELLED_BY_SELLER, "cancelled_at": _NOW, "cancellation_reason": "  \n"},
        ),
    ],
)
def test_incoherent_status_combinations_are_rejected(published_sale, buyer, constraint, fields):
    now = timezone.now()
    resolved = {key: now if value is _NOW else value for key, value in fields.items()}
    _assert_rejected(published_sale, buyer, constraint, **resolved)


# --- Fábrica de tests: invariante de stock ---------------------------------------------------


def test_factory_preserves_stock_invariant(
    published_sale, buyer, other_buyer, make_item, make_reservation
):
    brownie = make_item(published_sale, initial_stock=10, available_stock=10)
    cookie = make_item(published_sale, name="Cookie", initial_stock=5, available_stock=5)

    make_reservation(published_sale, buyer, [(brownie, 3), (cookie, 2)], public_code="UT-AAAAAA")
    make_reservation(
        published_sale,
        other_buyer,
        [(brownie, 1)],
        public_code="UT-BBBBBB",
        status=S.CANCELLED_BY_BUYER,
        cancelled_at=timezone.now(),
    )

    for item in (brownie, cookie):
        item.refresh_from_db()
        consumed = sum(
            ReservationItem.objects.filter(sale_item=item)
            .exclude(reservation__status__in=CANCELLED_STATUSES)
            .values_list("quantity", flat=True)
        )
        assert item.initial_stock - item.available_stock == consumed
    assert (brownie.available_stock, cookie.available_stock) == (7, 3)


# --- ReservationItem constraints -------------------------------------------------------------


def _line(reservation, sale_item, **overrides):
    data = {
        "item_name_snapshot": sale_item.name,
        "unit_price_snapshot": sale_item.unit_price,
        "quantity": 1,
    }
    data.update(overrides)
    return ReservationItem.objects.create(reservation=reservation, sale_item=sale_item, **data)


def test_sale_item_is_unique_per_reservation(published_sale, buyer, item, make_reservation):
    reservation = make_reservation(published_sale, buyer, [(item, 1)])
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        _line(reservation, item)
    assert _constraint_violated(exc, "unique_reservation_item_per_sale_item")


def test_quantity_must_be_at_least_one(published_sale, buyer, item, make_item, make_reservation):
    reservation = make_reservation(published_sale, buyer, [(item, 1)])
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        _line(reservation, make_item(published_sale, name="Cookie"), quantity=0)
    assert _constraint_violated(exc, "reservation_item_quantity_at_least_one")


@pytest.mark.parametrize("price", [Decimal("0"), Decimal("-0.50")])
def test_unit_price_snapshot_must_be_positive(
    published_sale, buyer, item, make_item, make_reservation, price
):
    reservation = make_reservation(published_sale, buyer, [(item, 1)])
    with pytest.raises(IntegrityError) as exc, transaction.atomic():
        _line(reservation, make_item(published_sale, name="Cookie"), unit_price_snapshot=price)
    assert _constraint_violated(exc, "reservation_item_unit_price_positive")


def test_sale_item_with_reservations_cannot_be_deleted_directly(
    published_sale, buyer, item, make_reservation
):
    from django.db.models import ProtectedError

    make_reservation(published_sale, buyer, [(item, 1)])
    with pytest.raises(ProtectedError):
        item.delete()


# --- Django Admin ----------------------------------------------------------------------------


def _admin_request(user):
    request = RequestFactory().get("/admin/reservations/reservation/")
    request.user = user
    return request


@pytest.mark.parametrize("model", [Reservation, ReservationItem])
def test_admin_is_registered_without_write_permissions_or_actions(admin_user, model):
    model_admin = site._registry[model]
    assert isinstance(model_admin, ReservationAdmin | ReservationItemAdmin)
    request = _admin_request(admin_user)
    assert model_admin.has_add_permission(request) is False
    assert model_admin.has_change_permission(request) is False
    assert model_admin.has_delete_permission(request) is False
    assert model_admin.get_actions(request) == {}


def test_admin_inline_is_read_only(admin_user):
    inline = ReservationItemInline(Reservation, site)
    request = _admin_request(admin_user)
    assert inline.has_add_permission(request) is False
    assert inline.has_change_permission(request) is False
    assert inline.has_delete_permission(request) is False


def test_admin_never_exposes_qr_nonce(admin_user):
    model_admin = site._registry[Reservation]
    request = _admin_request(admin_user)
    assert "qr_nonce" not in model_admin.get_fields(request)
    assert "qr_nonce" not in model_admin.get_readonly_fields(request)
    assert "qr_nonce" not in model_admin.get_list_display(request)


def test_admin_pages_render_without_qr_nonce(
    client, admin_user, published_sale, buyer, item, make_reservation
):
    reservation = make_reservation(published_sale, buyer, [(item, 2)])
    client.force_login(admin_user)

    changelist = client.get("/admin/reservations/reservation/")
    detail = client.get(f"/admin/reservations/reservation/{reservation.id}/change/")

    assert changelist.status_code == 200
    assert detail.status_code == 200
    for response in (changelist, detail):
        html = response.content.decode()
        assert "qr_nonce" not in html
        assert str(reservation.qr_nonce) not in html
    assert reservation.public_code in detail.content.decode()
