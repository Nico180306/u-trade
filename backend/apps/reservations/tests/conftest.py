import uuid
from decimal import Decimal

import pytest
from django.db.models import F
from django.utils import timezone

from apps.accounts.models import User
from apps.core.testing import USER_PASSWORD
from apps.reservations.models import CANCELLED_STATUSES, Reservation, ReservationItem
from apps.sales.models import SaleItem, SaleStatus
from apps.sales.tests.conftest import (  # noqa: F401  (fixtures reutilizadas)
    make_item,
    make_sale,
    other_seller_profile,
    seller_profile,
)


def _make_buyer(email: str) -> User:
    user = User.objects.create_user(
        email=email,
        password=USER_PASSWORD,
        full_name="Comprador Prueba",
        phone_number="0988888888",
    )
    user.email_verified_at = timezone.now()
    user.save(update_fields=["email_verified_at"])
    return user


@pytest.fixture
def buyer(db) -> User:
    return _make_buyer("carla@example.com")


@pytest.fixture
def other_buyer(db) -> User:
    return _make_buyer("diego@example.com")


@pytest.fixture
def published_sale(seller_profile, make_sale):  # noqa: F811
    return make_sale(seller_profile, status=SaleStatus.PUBLISHED)


@pytest.fixture
def make_reservation(db):
    """Fábrica directa por ORM (sin servicios) de reservas con sus líneas.

    Preserva el invariante de stock igual que el servicio real: si la reserva queda en un estado
    que consume stock (CONFIRMED, DELIVERED o NO_SHOW), descuenta `available_stock` de cada
    SaleItem con `F("available_stock") - qty` en un UPDATE atómico, de modo que siempre se cumple
    `initial_stock - available_stock == unidades de reservas que no devolvieron stock`. En los
    estados cancelados (CANCELLED_BY_*) el stock ya se habría restaurado, así que no se descuenta.
    Los objetos SaleItem recibidos se refrescan para reflejar el stock persistido. Un descuento
    mayor al stock disponible viola el CHECK de SaleItem, igual que en producción.
    """

    def _make(sale, buyer, items, **overrides) -> Reservation:
        total = sum((item.unit_price * qty for item, qty in items), Decimal("0"))
        data = {
            "client_request_id": uuid.uuid4(),
            "public_code": "UT-ABCDEF",
            "total_amount_snapshot": total,
        }
        data.update(overrides)
        reservation = Reservation.objects.create(sale=sale, buyer=buyer, **data)
        consumes_stock = reservation.status not in CANCELLED_STATUSES
        for item, qty in items:
            ReservationItem.objects.create(
                reservation=reservation,
                sale_item=item,
                item_name_snapshot=item.name,
                unit_price_snapshot=item.unit_price,
                quantity=qty,
            )
            if consumes_stock:
                SaleItem.objects.filter(pk=item.pk).update(
                    available_stock=F("available_stock") - qty
                )
                item.refresh_from_db(fields=["available_stock"])
        return reservation

    return _make
