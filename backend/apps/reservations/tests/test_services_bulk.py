"""Cancelaciones en bloque: venta cancelada y anonimización del comprador.

Aquí se prueban los servicios directamente; su conexión con sales.cancel_sale y
accounts.anonymize_user_account se prueba en test_integration_sales.py y
test_integration_accounts.py.
"""

import pytest
from django.core import mail
from django.utils import timezone

from apps.reservations import services
from apps.reservations.models import (
    ACCOUNT_DELETED_REASON,
    SALE_CANCELLED_REASON,
    Reservation,
    ReservationStatus,
)
from apps.reservations.tests.conftest import (
    active_sale_times,
    assert_stock_invariant,
    audit_actions_for,
    reserve,
)
from apps.sales.models import SaleItem

pytestmark = pytest.mark.django_db


def _stock(item) -> int:
    return SaleItem.objects.values_list("available_stock", flat=True).get(pk=item.pk)


def _status(reservation) -> str:
    return Reservation.objects.values_list("status", flat=True).get(pk=reservation.pk)


# --- Venta cancelada -------------------------------------------------------------------------


def test_cancelled_sale_cancels_only_its_confirmed_reservations(
    admin_user,
    seller_profile,
    buyer,
    other_buyer,
    active_sale,
    brownie,
    cookie,
    make_sale,
    make_item,
    make_reservation,
    django_capture_on_commit_callbacks,
):
    first, _ = reserve(buyer, active_sale, [(brownie, 2), (cookie, 1)])
    second, _ = reserve(other_buyer, active_sale, [(brownie, 3)])
    delivered = make_reservation(
        active_sale,
        other_buyer,
        [(cookie, 1)],
        status=ReservationStatus.DELIVERED,
        delivered_at=timezone.now(),
    )
    other_sale = make_sale(seller_profile, **active_sale_times())
    elsewhere, _ = reserve(buyer, other_sale, [(make_item(other_sale), 1)])

    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        count = services.cancel_reservations_for_cancelled_sale(active_sale, actor=admin_user)

    assert count == 2
    for reservation in (first, second):
        reservation.refresh_from_db()
        assert reservation.status == ReservationStatus.CANCELLED_BY_SELLER
        assert reservation.cancellation_reason == SALE_CANCELLED_REASON
        assert reservation.cancelled_at is not None
        assert audit_actions_for(reservation.id)[-1] == "RESERVATION_CANCELLED_BY_SALE"
    assert _status(delivered) == ReservationStatus.DELIVERED
    assert _status(elsewhere) == ReservationStatus.CONFIRMED
    # Stock agregado de las 2 reservas; la entrega no devuelve unidades.
    assert (_stock(brownie), _stock(cookie)) == (10, 9)
    assert_stock_invariant(brownie, cookie)
    assert len(callbacks) == 2
    assert sorted(m.to[0] for m in mail.outbox if "fue cancelada" in m.subject) == sorted(
        [buyer.email, other_buyer.email]
    )


def test_cancelled_sale_without_reservations_returns_zero(admin_user, active_sale):
    assert services.cancel_reservations_for_cancelled_sale(active_sale, actor=admin_user) == 0


def test_cancelled_sale_emails_wait_for_commit(
    admin_user, buyer, active_sale, brownie, django_capture_on_commit_callbacks
):
    reserve(buyer, active_sale, [(brownie, 1)])
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        services.cancel_reservations_for_cancelled_sale(active_sale, actor=admin_user)
    assert mail.outbox == [] and len(callbacks) == 1


# --- Anonimización del comprador -------------------------------------------------------------


def test_anonymization_cancels_every_confirmed_reservation_of_the_buyer(
    seller_profile,
    buyer,
    other_buyer,
    active_sale,
    brownie,
    make_sale,
    make_item,
    make_reservation,
    django_capture_on_commit_callbacks,
):
    other_sale = make_sale(seller_profile, **active_sale_times())
    other_item = make_item(other_sale)
    first, _ = reserve(buyer, active_sale, [(brownie, 2)])
    second, _ = reserve(buyer, other_sale, [(other_item, 1)])
    delivered = make_reservation(
        active_sale,
        buyer,
        [(brownie, 1)],
        status=ReservationStatus.DELIVERED,
        delivered_at=timezone.now(),
    )
    foreign, _ = reserve(other_buyer, active_sale, [(brownie, 1)])
    mail.outbox.clear()

    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        count = services.cancel_buyer_reservations_for_anonymization(buyer)

    assert count == 2
    for reservation in (first, second):
        reservation.refresh_from_db()
        assert reservation.status == ReservationStatus.CANCELLED_BY_BUYER
        assert reservation.cancellation_reason == ACCOUNT_DELETED_REASON
        assert audit_actions_for(reservation.id)[-1] == "RESERVATION_CANCELLED_ACCOUNT_DELETED"
    assert _status(delivered) == ReservationStatus.DELIVERED
    assert _status(foreign) == ReservationStatus.CONFIRMED
    assert (_stock(brownie), _stock(other_item)) == (8, 10)  # quedan delivered(1)+foreign(1)
    assert_stock_invariant(brownie, other_item)
    assert callbacks == [] and mail.outbox == []


def test_anonymization_without_reservations_returns_zero(buyer):
    assert services.cancel_buyer_reservations_for_anonymization(buyer) == 0
