"""Regla 2 (GET puros) y consultas sin N+1 en los GET de reservas."""

from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.testing import write_statements
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import _make_buyer, reserve
from apps.sales.models import SaleStatus

pytestmark = pytest.mark.django_db

# Consultas por GET (fijadas para detectar regresiones):
#   comprador: sesión + usuario + reservas (JOIN venta/vendedor) + prefetch de líneas = 4
#   vendedor:  sesión + usuario + perfil activo (IsActiveSeller) + propiedad de la venta
#              + reservas (JOIN venta/comprador) + prefetch de líneas = 6
BUYER_LIST_QUERIES = 4
SELLER_LIST_QUERIES = 6


def _get(client, path):
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(path)
    assert response.status_code == 200, response.content
    return response, ctx


def test_get_endpoints_do_not_write(buyer_client, seller_client, buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    for client, path in [
        (buyer_client, "/api/v1/reservations/me/"),
        (buyer_client, f"/api/v1/reservations/{reservation.id}/"),
        (seller_client, f"/api/v1/seller/sales/{active_sale.id}/reservations/"),
    ]:
        _, ctx = _get(client, path)
        assert write_statements(ctx) == [], path


def test_reading_an_overdue_reservation_does_not_materialize_no_show(
    buyer_client, seller_client, buyer, seller_profile, make_sale, make_item, make_reservation
):
    """Venta CLOSED con una reserva CONFIRMED vencida: leerla no la pasa a NO_SHOW (G)."""
    now = timezone.now()
    closed = make_sale(
        seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=8),
        ends_at=now - timedelta(hours=5),
    )
    reservation = make_reservation(closed, buyer, [(make_item(closed), 1)])
    before = Reservation.objects.values_list("status", "updated_at").get(pk=reservation.pk)

    for client, path in [
        (buyer_client, "/api/v1/reservations/me/"),
        (buyer_client, f"/api/v1/reservations/{reservation.id}/"),
        (seller_client, f"/api/v1/seller/sales/{closed.id}/reservations/"),
    ]:
        response, ctx = _get(client, path)
        assert write_statements(ctx) == []

    after = Reservation.objects.values_list("status", "updated_at").get(pk=reservation.pk)
    assert after == before and after[0] == ReservationStatus.CONFIRMED
    detail = buyer_client.get(f"/api/v1/reservations/{reservation.id}/").json()
    assert detail["status"] == ReservationStatus.CONFIRMED and detail["can_cancel"] is False


def _fill(sale, item, count, *, start=0):
    for i in range(start, start + count):
        buyer = _make_buyer(f"lote{i}@example.com")
        reserve(buyer, sale, [(item, 1)])


def test_buyer_list_runs_a_fixed_number_of_queries(
    buyer_client, buyer, seller_profile, make_sale, make_item
):
    def add_reservations(count):
        for _ in range(count):
            sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
            reserve(buyer, sale, [(make_item(sale), 1), (make_item(sale, name="Otro"), 1)])

    add_reservations(1)
    _, few = _get(buyer_client, "/api/v1/reservations/me/")
    add_reservations(4)
    response, many = _get(buyer_client, "/api/v1/reservations/me/")

    assert len(response.json()["results"]) == 5
    assert len(few) == len(many) == BUYER_LIST_QUERIES, [q["sql"] for q in many]


def test_seller_list_runs_a_fixed_number_of_queries(seller_client, active_sale, make_item):
    item = make_item(active_sale, initial_stock=50, available_stock=50)
    _fill(active_sale, item, 1)
    _, few = _get(seller_client, f"/api/v1/seller/sales/{active_sale.id}/reservations/")
    _fill(active_sale, item, 4, start=1)
    response, many = _get(seller_client, f"/api/v1/seller/sales/{active_sale.id}/reservations/")

    assert len(response.json()["results"]) == 5
    assert len(few) == len(many) == SELLER_LIST_QUERIES, [q["sql"] for q in many]
