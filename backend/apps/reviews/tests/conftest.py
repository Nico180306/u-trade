"""Fixtures de reseñas: reutilizan las de reservations y sales."""

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.reservations.models import CANCELLED_STATUSES, Reservation, ReservationStatus
from apps.reservations.tests.conftest import (  # noqa: F401  (fixtures reutilizadas)
    _client_for,
    _make_buyer,
    _make_seller,
    active_sale,
    buyer,
    buyer_client,
    make_item,
    make_reservation,
    make_sale,
    other_buyer,
    other_buyer_client,
    other_seller_profile,
    seller_client,
    seller_profile,
)
from apps.reviews.models import Review
from apps.sales.models import SaleStatus


def closed_sale_times() -> dict:
    """PUBLISHED cerrada hace más de 2 h (CLOSED): pedidos ya entregados y conciliados."""
    ends_at = timezone.now() - timedelta(hours=3)
    return {
        "status": SaleStatus.PUBLISHED,
        "starts_at": ends_at - timedelta(hours=2),
        "ends_at": ends_at,
    }


@pytest.fixture
def make_delivered(seller_profile, make_sale, make_item, make_reservation):  # noqa: F811
    """Reserva DELIVERED por ORM (sin servicios) en una venta propia del vendedor indicado."""

    def _make(buyer, *, seller=None, status=ReservationStatus.DELIVERED) -> Reservation:  # noqa: F811
        sale = make_sale(seller or seller_profile, **closed_sale_times())
        item = make_item(sale)
        fields = {"status": status}
        if status == ReservationStatus.DELIVERED:
            fields["delivered_at"] = sale.ends_at - timedelta(minutes=30)
        elif status in CANCELLED_STATUSES:
            fields["cancelled_at"] = sale.starts_at
            if status == ReservationStatus.CANCELLED_BY_SELLER:
                fields["cancellation_reason"] = "Producto agotado."
        return make_reservation(sale, buyer, [(item, 1)], **fields)

    return _make


@pytest.fixture
def make_review(make_delivered):
    """Review por ORM (sin servicios) sobre una reserva DELIVERED nueva."""

    def _make(buyer, *, seller=None, rating: int = 5, **fields) -> Review:  # noqa: F811
        reservation = make_delivered(buyer, seller=seller)
        return Review.objects.create(
            reservation=reservation,
            seller=reservation.sale.seller,
            buyer=buyer,
            rating=rating,
            **fields,
        )

    return _make
