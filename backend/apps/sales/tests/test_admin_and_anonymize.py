"""Admin de solo lectura con acción de cancelar, y bloqueo al anonimizar cuentas con ventas."""

from datetime import timedelta

import pytest
from django.contrib.admin.sites import site
from django.test import RequestFactory
from django.utils import timezone

from apps.accounts.services import anonymize_user_account
from apps.core.exceptions import DomainError
from apps.core.testing import assert_error
from apps.sales.admin import ScheduledSaleAdmin
from apps.sales.models import SaleStatus, ScheduledSale

pytestmark = pytest.mark.django_db


# --- Admin -----------------------------------------------------------------------------------


@pytest.fixture
def sale_admin():
    return site._registry[ScheduledSale]


def _request(user):
    request = RequestFactory().post("/admin/sales/scheduledsale/")
    request.user = user
    request.session = {}
    request._messages = _Messages()
    return request


class _Messages:
    def __init__(self):
        self.stored = []

    def add(self, level, message, extra_tags=""):
        self.stored.append(message)


def test_admin_is_registered_and_read_only(sale_admin, admin_user, seller_profile, make_sale):
    sale = make_sale(seller_profile)
    request = _request(admin_user)
    assert isinstance(sale_admin, ScheduledSaleAdmin)
    assert sale_admin.has_add_permission(request) is False
    assert sale_admin.has_delete_permission(request, sale) is False
    readonly = sale_admin.get_readonly_fields(request, sale)
    assert {"title", "status", "starts_at", "ends_at"} <= set(readonly)


def test_cancel_action_delegates_to_the_service(
    sale_admin, admin_user, seller_profile, make_sale, audit_actions
):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)

    sale_admin.cancel_sales(_request(admin_user), ScheduledSale.objects.filter(pk=sale.pk))

    sale.refresh_from_db()
    assert sale.status == SaleStatus.CANCELLED
    assert audit_actions(sale.id) == ["SALE_CANCELLED"]


def test_cancel_action_reports_sales_that_cannot_be_cancelled(
    sale_admin, admin_user, seller_profile, make_sale
):
    cancelled = make_sale(seller_profile, status=SaleStatus.CANCELLED)
    request = _request(admin_user)

    sale_admin.cancel_sales(request, ScheduledSale.objects.filter(pk=cancelled.pk))

    assert any("ya está cancelada" in message for message in request._messages.stored)


def test_phase_column_is_derived_not_stored(sale_admin, seller_profile, make_sale):
    now = timezone.now()
    sale = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=1),
        ends_at=now + timedelta(hours=1),
    )
    assert sale_admin.phase(sale) == "ACTIVE"
    assert sale_admin.phase(make_sale(seller_profile)) == "—"


# --- Anonimización ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("starts_delta", "ends_delta"),
    [(1, 3), (-1, 1), (-3, -1)],
    ids=["proxima", "activa", "en_conciliacion"],
)
def test_anonymize_is_blocked_with_open_published_sales(
    seller_profile, make_sale, starts_delta, ends_delta
):
    now = timezone.now()
    make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now + timedelta(hours=starts_delta),
        ends_at=now + timedelta(hours=ends_delta),
    )
    user = seller_profile.user
    email = user.email

    with pytest.raises(DomainError) as exc:
        anonymize_user_account(user)

    assert exc.value.code == "SELLER_HAS_ACTIVE_SALES"
    assert exc.value.status_code == 409
    user.refresh_from_db()
    seller_profile.refresh_from_db()
    assert user.email == email and user.is_active
    assert seller_profile.is_active


def test_anonymize_is_allowed_when_sales_are_draft_cancelled_or_closed(seller_profile, make_sale):
    now = timezone.now()
    make_sale(seller_profile)  # DRAFT
    make_sale(seller_profile, status=SaleStatus.CANCELLED)
    make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=6),
        ends_at=now - timedelta(hours=4),  # CLOSED: pasó la ventana de 2 h
    )
    user = seller_profile.user

    anonymize_user_account(user)

    user.refresh_from_db()
    assert user.is_active is False


def test_delete_endpoint_returns_409_for_a_seller_with_active_sales(
    seller_client, seller_profile, make_sale
):
    from apps.core.testing import USER_PASSWORD

    make_sale(seller_profile, status=SaleStatus.PUBLISHED)

    response = seller_client.post(
        "/api/v1/auth/me/delete/", {"current_password": USER_PASSWORD}, format="json"
    )

    assert_error(response, 409, "SELLER_HAS_ACTIVE_SALES")
    seller_profile.user.refresh_from_db()
    assert seller_profile.user.is_active


# --- Formulario de cambio de solo lectura (vía HTTP) -----------------------------------------


@pytest.fixture
def superuser_client(db):
    from django.test import Client

    from apps.accounts.models import User

    superuser = User.objects.create_superuser(email="root@example.com", password="x-Clave-123")
    client = Client()
    client.force_login(superuser)
    return client


def test_cancel_action_from_the_list_still_calls_the_service(
    superuser_client, seller_profile, make_sale, monkeypatch
):
    from apps.sales import services

    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    calls = []
    original = services.cancel_sale

    def spy(sale_id, **kwargs):
        calls.append(sale_id)
        return original(sale_id, **kwargs)

    monkeypatch.setattr(services, "cancel_sale", spy)

    response = superuser_client.post(
        "/admin/sales/scheduledsale/",
        {"action": "cancel_sales", "_selected_action": [str(sale.pk)]},
    )

    assert response.status_code == 302
    assert calls == [sale.pk]
    sale.refresh_from_db()
    assert sale.status == SaleStatus.CANCELLED


def test_change_form_post_is_forbidden_and_leaves_the_sale_untouched(
    superuser_client, seller_profile, make_sale
):
    sale = make_sale(seller_profile)
    before = ScheduledSale.objects.values().get(pk=sale.pk)

    response = superuser_client.post(
        f"/admin/sales/scheduledsale/{sale.pk}/change/",
        {"title": "Cambiado a mano", "status": SaleStatus.PUBLISHED},
    )

    assert response.status_code == 403
    assert ScheduledSale.objects.values().get(pk=sale.pk) == before


def test_change_form_still_opens_in_read_only_mode(superuser_client, seller_profile, make_sale):
    sale = make_sale(seller_profile)

    response = superuser_client.get(f"/admin/sales/scheduledsale/{sale.pk}/change/")

    assert response.status_code == 200
    assert b'name="_save"' not in response.content
