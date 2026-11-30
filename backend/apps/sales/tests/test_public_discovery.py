"""Descubrimiento público: GET /api/v1/sales/ y GET /api/v1/sales/{id}/ (AllowAny, solo lectura)."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.testing import assert_error, make_client, write_statements
from apps.sales import public_views
from apps.sales.models import SaleStatus
from apps.sales.selectors import ecuador_day_utc_bounds

pytestmark = pytest.mark.django_db

LIST_URL = "/api/v1/sales/"
# Los tests que crean ventas relativas a la hora real usan scope=all, para no fallar cerca de la
# medianoche de Ecuador (una venta "en 1 hora" podría caer ya en el día siguiente).
ALL = {"scope": "all"}


def _detail_url(sale_id) -> str:
    return f"/api/v1/sales/{sale_id}/"


@pytest.fixture
def anon():
    """Visitante anónimo (GUEST) que llega a través de la Pages Function."""
    return make_client()


@pytest.fixture
def published(seller_profile, make_sale, make_item):
    """Fábrica de ventas PUBLISHED con un ítem activo (reservables)."""

    def _make(seller=None, **overrides):
        overrides.setdefault("status", SaleStatus.PUBLISHED)
        sale = make_sale(seller or seller_profile, **overrides)
        make_item(sale)
        return sale

    return _make


@pytest.fixture
def frozen_now(monkeypatch):
    """Fija el `now` que usan las vistas públicas (filtro, phase y server_time)."""

    def _freeze(moment: datetime) -> datetime:
        monkeypatch.setattr(public_views.timezone, "now", lambda: moment)
        return moment

    return _freeze


def _ids(response) -> list[str]:
    assert response.status_code == 200, response.content
    return [sale["id"] for sale in response.json()["results"]]


def _all_keys(value) -> set[str]:
    """Todas las claves de un JSON, en cualquier nivel de anidación."""
    if isinstance(value, dict):
        return set(value) | {key for child in value.values() for key in _all_keys(child)}
    if isinstance(value, list):
        return {key for child in value for key in _all_keys(child)}
    return set()


# --- Día de Ecuador en UTC ---------------------------------------------------------------------


def test_ecuador_day_bounds_are_converted_to_utc():
    # 30/11 02:35 UTC es todavía el 29/11 a las 21:35 en Guayaquil (UTC-5).
    start, end = ecuador_day_utc_bounds(datetime(2026, 11, 30, 2, 35, tzinfo=UTC))

    assert start == datetime(2026, 11, 29, 5, 0, tzinfo=UTC)
    assert end == datetime(2026, 11, 30, 5, 0, tzinfo=UTC)
    assert end - start == timedelta(days=1)


def test_ecuador_day_starts_at_local_midnight():
    # 05:00 UTC es exactamente la medianoche en Ecuador: empieza un día nuevo.
    start, end = ecuador_day_utc_bounds(datetime(2026, 11, 30, 5, 0, tzinfo=UTC))

    assert start == datetime(2026, 11, 30, 5, 0, tzinfo=UTC)
    assert end == datetime(2026, 12, 1, 5, 0, tzinfo=UTC)


# --- Acceso anónimo y forma de la respuesta ----------------------------------------------------


def test_anonymous_list_returns_server_time_in_utc_iso8601(anon, published):
    sale = published()

    response = anon.get(LIST_URL, ALL)

    assert response.status_code == 200, response.content
    body = response.json()
    assert set(body) == {"server_time", "results"}
    assert body["server_time"].endswith("Z")
    datetime.fromisoformat(body["server_time"])
    assert [item["id"] for item in body["results"]] == [str(sale.id)]


def test_anonymous_detail_returns_active_items_and_server_time(
    anon, published, make_item, frozen_now
):
    now = frozen_now(timezone.now())
    sale = published(starts_at=now - timedelta(minutes=5), ends_at=now + timedelta(hours=2))

    body = anon.get(_detail_url(sale.id)).json()

    assert body["id"] == str(sale.id)
    assert body["phase"] == "ACTIVE"
    assert body["server_time"].endswith("Z")
    assert len(body["items"]) == 1
    assert set(body["items"][0]) == {
        "id",
        "name",
        "description",
        "unit_price",
        "image_url",
        "available_stock",
        "max_per_buyer",
        "display_order",
    }


def test_summary_totals_only_count_active_items(anon, seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    make_item(sale, name="Brownie", unit_price=Decimal("2.00"), available_stock=4)
    make_item(
        sale,
        name="Galleta",
        unit_price=Decimal("0.75"),
        available_stock=6,
        image_url="https://res.cloudinary.com/utrade/galleta.webp",
        display_order=1,
    )
    make_item(sale, name="Oculto", unit_price=Decimal("0.10"), available_stock=9, is_active=False)

    [summary] = anon.get(LIST_URL, ALL).json()["results"]
    detail = anon.get(_detail_url(sale.id)).json()

    assert summary["items_count"] == 2
    assert summary["total_available_stock"] == 10
    assert summary["min_unit_price"] == "0.75"
    assert summary["cover_image_url"] == "https://res.cloudinary.com/utrade/galleta.webp"
    assert [item["name"] for item in detail["items"]] == ["Brownie", "Galleta"]


# --- Borde horario America/Guayaquil (UTC-5) ---------------------------------------------------


def test_sale_at_2330_ecuador_is_today_but_0030_next_day_is_not(anon, published, frozen_now):
    # 10:00 del 1/12 en Ecuador (15:00 UTC). El día local termina a las 05:00 UTC del 2/12.
    frozen_now(datetime(2030, 12, 1, 15, 0, tzinfo=UTC))
    late_tonight = published(  # 23:30 Ecuador del 1/12 = 04:30 UTC del 2/12
        starts_at=datetime(2030, 12, 2, 4, 30, tzinfo=UTC),
        ends_at=datetime(2030, 12, 2, 6, 0, tzinfo=UTC),
    )
    after_midnight = published(  # 00:30 Ecuador del 2/12 = 05:30 UTC del 2/12
        starts_at=datetime(2030, 12, 2, 5, 30, tzinfo=UTC),
        ends_at=datetime(2030, 12, 2, 7, 0, tzinfo=UTC),
    )

    assert _ids(anon.get(LIST_URL, {"scope": "today"})) == [str(late_tonight.id)]
    assert set(_ids(anon.get(LIST_URL, {"scope": "all"}))) == {
        str(late_tonight.id),
        str(after_midnight.id),
    }


def test_today_includes_a_sale_that_started_yesterday_and_is_still_active(
    anon, published, frozen_now
):
    now = frozen_now(datetime(2030, 12, 1, 15, 0, tzinfo=UTC))
    started_yesterday = published(
        starts_at=now - timedelta(days=1), ends_at=now + timedelta(hours=1)
    )

    assert _ids(anon.get(LIST_URL)) == [str(started_yesterday.id)]


def test_active_sales_come_first_then_upcoming(anon, published, frozen_now):
    now = frozen_now(datetime(2030, 12, 1, 15, 0, tzinfo=UTC))
    upcoming_late = published(starts_at=now + timedelta(hours=3), ends_at=now + timedelta(hours=4))
    active_long = published(starts_at=now - timedelta(hours=1), ends_at=now + timedelta(hours=5))
    upcoming_soon = published(starts_at=now + timedelta(hours=1), ends_at=now + timedelta(hours=2))
    active_short = published(starts_at=now - timedelta(hours=1), ends_at=now + timedelta(hours=1))

    body = anon.get(LIST_URL).json()

    assert [sale["id"] for sale in body["results"]] == [
        str(active_short.id),
        str(active_long.id),
        str(upcoming_soon.id),
        str(upcoming_late.id),
    ]
    assert [sale["phase"] for sale in body["results"]] == [
        "ACTIVE",
        "ACTIVE",
        "UPCOMING",
        "UPCOMING",
    ]


# --- Exclusiones -------------------------------------------------------------------------------


def test_non_reservable_sales_are_hidden_from_list_and_detail(
    anon, seller_profile, other_seller_profile, make_sale, make_item, published
):
    now = timezone.now()
    visible = published()
    draft = published(status=SaleStatus.DRAFT)
    cancelled = published(status=SaleStatus.CANCELLED)
    reconciling = published(starts_at=now - timedelta(hours=3), ends_at=now - timedelta(minutes=1))
    closed = published(starts_at=now - timedelta(days=2), ends_at=now - timedelta(days=1))
    no_active_items = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    make_item(no_active_items, is_active=False)
    no_items = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    inactive_seller = published(seller=other_seller_profile)
    other_seller_profile.is_active = False
    other_seller_profile.save(update_fields=["is_active"])

    assert _ids(anon.get(LIST_URL, {"scope": "all"})) == [str(visible.id)]
    for hidden in (
        draft,
        cancelled,
        reconciling,
        closed,
        no_active_items,
        no_items,
        inactive_seller,
    ):
        assert_error(anon.get(_detail_url(hidden.id)), 404, "NOT_FOUND")


def test_sales_of_an_inactive_user_are_hidden(anon, seller_profile, published):
    sale = published()
    seller_profile.user.is_active = False
    seller_profile.user.save(update_fields=["is_active"])

    assert _ids(anon.get(LIST_URL, ALL)) == []
    assert_error(anon.get(_detail_url(sale.id)), 404, "NOT_FOUND")


def test_unknown_sale_is_404(anon):
    assert_error(anon.get(_detail_url(uuid.uuid4())), 404, "NOT_FOUND")


def test_list_has_no_duplicates_for_sales_with_many_active_items(anon, published, make_item):
    sale = published()
    make_item(sale, name="Segundo")
    make_item(sale, name="Tercero")

    assert _ids(anon.get(LIST_URL, ALL)) == [str(sale.id)]


# --- Filtros -----------------------------------------------------------------------------------


def test_phase_filter(anon, published, frozen_now):
    now = frozen_now(datetime(2030, 12, 1, 15, 0, tzinfo=UTC))
    active = published(starts_at=now - timedelta(hours=1), ends_at=now + timedelta(hours=1))
    upcoming = published(starts_at=now + timedelta(hours=1), ends_at=now + timedelta(hours=2))

    assert _ids(anon.get(LIST_URL, {"phase": "ACTIVE"})) == [str(active.id)]
    assert _ids(anon.get(LIST_URL, {"phase": "UPCOMING"})) == [str(upcoming.id)]


def test_seller_filter(anon, published, other_seller_profile):
    mine = published()
    published(seller=other_seller_profile)

    response = anon.get(LIST_URL, {"scope": "all", "seller_id": str(mine.seller_id)})

    assert _ids(response) == [str(mine.id)]


@pytest.mark.parametrize(
    "params",
    [
        {"phase": "CLOSED"},
        {"phase": "RECONCILING"},
        {"phase": "activa"},
        {"seller_id": "no-uuid"},
        {"scope": "ayer"},
    ],
)
def test_invalid_filters_are_a_validation_error(anon, params):
    assert_error(anon.get(LIST_URL, params), 400, "VALIDATION_ERROR")


# --- Privacidad LOPDP --------------------------------------------------------------------------


def test_public_responses_never_expose_seller_contact_data(anon, published):
    sale = published()

    list_keys = _all_keys(anon.get(LIST_URL, ALL).json())
    detail_keys = _all_keys(anon.get(_detail_url(sale.id)).json())

    for keys in (list_keys, detail_keys):
        assert "contact_phone" not in keys
        assert {"email", "uisek_email", "user", "phone_number"}.isdisjoint(keys)
    assert set(anon.get(LIST_URL, ALL).json()["results"][0]["seller"]) == {
        "id",
        "venture_name",
        "logo_url",
        "avg_rating",
        "reviews_count",
        "releases_count",
    }


def test_seller_phone_value_is_not_in_the_raw_response(anon, published):
    sale = published()

    for url in (f"{LIST_URL}?scope=all", _detail_url(sale.id)):
        assert "0991234567" not in anon.get(url).content.decode()


# --- Rendimiento y pureza ----------------------------------------------------------------------


def test_list_runs_a_constant_number_of_queries(
    anon, seller_profile, other_seller_profile, make_sale, make_item, django_assert_max_num_queries
):
    for index in range(10):
        seller = seller_profile if index % 2 else other_seller_profile
        sale = make_sale(seller, status=SaleStatus.PUBLISHED)
        for position in range(3):
            make_item(sale, name=f"Producto {position}", display_order=position)

    # 1 consulta de ventas + vendedor y 1 de ítems activos, sin importar cuántas ventas haya.
    with django_assert_max_num_queries(2):
        response = anon.get(LIST_URL, ALL)

    assert len(response.json()["results"]) == 10


def test_detail_runs_a_constant_number_of_queries(
    anon, published, make_item, django_assert_max_num_queries
):
    sale = published()
    for position in range(5):
        make_item(sale, name=f"Producto {position}")

    with django_assert_max_num_queries(2):
        response = anon.get(_detail_url(sale.id))

    assert len(response.json()["items"]) == 6


def test_public_get_endpoints_do_not_write(anon, published):
    sale = published()

    for url, params in (
        (LIST_URL, {}),
        (LIST_URL, {"scope": "all", "phase": "UPCOMING", "seller_id": str(sale.seller_id)}),
        (_detail_url(sale.id), {}),
    ):
        with CaptureQueriesContext(connection) as ctx:
            response = anon.get(url, params)
        assert response.status_code == 200, response.content
        assert write_statements(ctx) == []
