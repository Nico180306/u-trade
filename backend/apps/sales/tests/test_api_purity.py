"""Regla 2: los GET de ventas no escriben en la base de datos."""

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.core.testing import write_statements
from apps.sales.models import SaleStatus

pytestmark = pytest.mark.django_db


def _assert_pure(client, path: str, params: dict | None = None):
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(path, params or {})
    assert response.status_code == 200, response.content
    assert write_statements(ctx) == []


def test_sales_get_endpoints_do_not_write(seller_client, seller_profile, make_sale, make_item):
    sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    make_item(sale)

    _assert_pure(seller_client, "/api/v1/seller/sales/")
    _assert_pure(seller_client, "/api/v1/seller/sales/", {"status": "PUBLISHED"})
    _assert_pure(seller_client, f"/api/v1/seller/sales/{sale.id}/")
    _assert_pure(seller_client, f"/api/v1/seller/sales/{sale.id}/items/")


def test_list_endpoint_runs_a_constant_number_of_queries(
    seller_client, seller_profile, make_sale, make_item
):
    for _ in range(3):
        sale = make_sale(seller_profile)
        make_item(sale)
        make_item(sale, name="Otro")

    with CaptureQueriesContext(connection) as few:
        seller_client.get("/api/v1/seller/sales/")

    for _ in range(4):
        sale = make_sale(seller_profile)
        make_item(sale)
        make_item(sale, name="Otro")

    with CaptureQueriesContext(connection) as many:
        seller_client.get("/api/v1/seller/sales/")

    assert len(many) == len(few)
