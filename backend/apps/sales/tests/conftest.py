from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.accounts.models import User
from apps.core.testing import USER_PASSWORD
from apps.sales.models import PaymentMethod, SaleItem, SaleStatus, ScheduledSale
from apps.sellers.models import SellerProfile


def _make_seller(email: str, venture_name: str) -> SellerProfile:
    user = User.objects.create_user(
        email=email,
        password=USER_PASSWORD,
        full_name="Vendedor Prueba",
        phone_number="0999999999",
    )
    user.uisek_email = f"{email.split('@')[0]}@uisek.edu.ec"
    user.uisek_email_verified_at = timezone.now()
    user.save(update_fields=["uisek_email", "uisek_email_verified_at"])
    return SellerProfile.objects.create(
        user=user,
        venture_name=venture_name,
        description="Emprendimiento de prueba.",
        contact_phone="0991234567",
    )


@pytest.fixture
def seller_profile(db) -> SellerProfile:
    return _make_seller("ana@example.com", "Brownies de Ana")


@pytest.fixture
def other_seller_profile(db) -> SellerProfile:
    return _make_seller("luis@example.com", "Empanadas de Luis")


@pytest.fixture
def make_sale(db):
    """Fábrica de ventas. Por defecto: DRAFT que empieza en 1 h y dura 2 h."""

    def _make(seller, **overrides) -> ScheduledSale:
        now = timezone.now()
        data = {
            "title": "Venta de prueba",
            "location_text": "Cafetería UISEK",
            "starts_at": now + timedelta(hours=1),
            "ends_at": now + timedelta(hours=3),
            "accepted_payment_methods": [PaymentMethod.CASH],
            "status": SaleStatus.DRAFT,
        }
        data.update(overrides)
        return ScheduledSale.objects.create(seller=seller, **data)

    return _make


@pytest.fixture
def make_item(db):
    def _make(sale, **overrides) -> SaleItem:
        data = {
            "name": "Brownie",
            "unit_price": Decimal("1.50"),
            "initial_stock": 10,
            "available_stock": 10,
        }
        data.update(overrides)
        return SaleItem.objects.create(sale=sale, **data)

    return _make


@pytest.fixture
def cloudinary_config():
    """Configura un cloud de prueba y restaura la configuración original al terminar."""
    import cloudinary

    previous = cloudinary.config()
    saved = (previous.cloud_name, previous.api_key, previous.api_secret)
    cloudinary.config(cloud_name="utrade-test", api_key="123456789", api_secret="secret-no-exponer")
    yield cloudinary.config()
    cloudinary.config(cloud_name=saved[0], api_key=saved[1], api_secret=saved[2])


@pytest.fixture
def audit_actions():
    """Devuelve una función que lista las acciones de AuditLog registradas para una entidad."""
    from apps.core.models import AuditLog

    def _actions(entity_id) -> list[str]:
        return list(
            AuditLog.objects.filter(entity_id=entity_id)
            .order_by("created_at")
            .values_list("action", flat=True)
        )

    return _actions


@pytest.fixture
def admin_user(db) -> User:
    return User.objects.create_user(
        email="admin@example.com", password=USER_PASSWORD, is_staff=True
    )


def _client_for(email: str):
    from apps.core.testing import bootstrap_csrf, login, make_client

    client = bootstrap_csrf(make_client())
    response = login(client, email=email)
    assert response.status_code == 200, response.content
    return client


@pytest.fixture
def seller_client(seller_profile):
    """Cliente HTTP autenticado como el vendedor de `seller_profile` (ana@example.com)."""
    return _client_for("ana@example.com")


@pytest.fixture
def other_seller_client(other_seller_profile):
    """Cliente HTTP autenticado como otro vendedor (luis@example.com)."""
    return _client_for("luis@example.com")
