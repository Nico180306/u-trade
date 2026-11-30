import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.db.models import F
from django.utils import timezone

from apps.accounts.models import User
from apps.core.models import AuditLog
from apps.core.testing import USER_PASSWORD
from apps.reservations import services
from apps.reservations.models import CANCELLED_STATUSES, Reservation, ReservationItem
from apps.reservations.services import generate_public_code
from apps.sales.models import SaleItem, SaleStatus
from apps.sales.tests.conftest import (  # noqa: F401  (fixtures reutilizadas)
    _client_for,
    _make_seller,
    make_item,
    make_sale,
    other_seller_client,
    other_seller_profile,
    seller_client,
    seller_profile,
)

# --- Helpers sin fixtures (también los usan los TransactionTestCase de concurrencia) ----------


def reserve(buyer, sale, lines, *, request_id=None):
    """Atajo de services.create_reservation con [(sale_item, qty), ...]."""
    return services.create_reservation(
        buyer,
        sale_id=sale.id,
        items=[{"sale_item_id": item.id, "quantity": qty} for item, qty in lines],
        client_request_id=request_id or uuid.uuid4(),
    )


def backdate(reservation, *, minutes: int) -> Reservation:
    """Mueve created_at hacia el pasado (auto_now_add no se puede fijar al crear)."""
    created_at = timezone.now() - timedelta(minutes=minutes)
    Reservation.objects.filter(pk=reservation.pk).update(created_at=created_at)
    reservation.refresh_from_db()
    return reservation


def active_sale_times(*, started_minutes_ago: int = 60, ends_in_minutes: int = 120) -> dict:
    now = timezone.now()
    return {
        "status": SaleStatus.PUBLISHED,
        "starts_at": now - timedelta(minutes=started_minutes_ago),
        "ends_at": now + timedelta(minutes=ends_in_minutes),
    }


def consumed_units(item) -> int:
    """Unidades de reservas que no devolvieron stock (CONFIRMED/DELIVERED/NO_SHOW)."""
    return sum(
        ReservationItem.objects.filter(sale_item=item)
        .exclude(reservation__status__in=CANCELLED_STATUSES)
        .values_list("quantity", flat=True)
    )


def assert_stock_invariant(*items) -> None:
    for item in items:
        item.refresh_from_db()
        assert item.initial_stock - item.available_stock == consumed_units(item), item


def audit_actions_for(entity_id) -> list[str]:
    return list(
        AuditLog.objects.filter(entity_id=entity_id)
        .order_by("created_at")
        .values_list("action", flat=True)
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
def buyer_client(buyer):
    """Cliente HTTP con sesión + CSRF del comprador `buyer` (pasa por el proxy simulado)."""
    return _client_for(buyer.email)


@pytest.fixture
def other_buyer_client(other_buyer):
    return _client_for(other_buyer.email)


@pytest.fixture
def published_sale(seller_profile, make_sale):  # noqa: F811
    """PUBLISHED en fase UPCOMING (empieza en 1 h, dura 2 h)."""
    return make_sale(seller_profile, status=SaleStatus.PUBLISHED)


@pytest.fixture
def active_sale(seller_profile, make_sale):  # noqa: F811
    """PUBLISHED en fase ACTIVE: empezó hace 1 h y termina en 2 h."""
    return make_sale(seller_profile, **active_sale_times())


@pytest.fixture
def brownie(active_sale, make_item):  # noqa: F811
    return make_item(active_sale, name="Brownie", unit_price=Decimal("1.50"))


@pytest.fixture
def cookie(active_sale, make_item):  # noqa: F811
    return make_item(active_sale, name="Cookie", unit_price=Decimal("0.75"))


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
            "public_code": generate_public_code(),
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
