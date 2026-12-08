"""Endpoints de ventas del vendedor: flujo feliz, formato de errores y propiedad estricta."""

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.testing import assert_error, make_client
from apps.sales.models import SaleStatus, ScheduledSale

pytestmark = pytest.mark.django_db

SALES = "/api/v1/seller/sales/"


def sale_url(sale_id, suffix: str = "") -> str:
    return f"{SALES}{sale_id}/{suffix}"


def payload(**overrides) -> dict:
    now = timezone.now()
    data = {
        "title": "Venta de brownies",
        "location_text": "Cafetería UISEK",
        "starts_at": (now + timedelta(hours=1)).isoformat(),
        "ends_at": (now + timedelta(hours=3)).isoformat(),
        "accepted_payment_methods": ["CASH", "DEUNA"],
    }
    data.update(overrides)
    return data


ITEM = {"name": "Brownie", "unit_price": "1.50", "initial_stock": 10}


def create_sale(client, **overrides) -> dict:
    response = client.post(SALES, payload(**overrides), format="json")
    assert response.status_code == 201, response.content
    return response.json()


# --- Acceso ----------------------------------------------------------------------------------


def test_anonymous_cannot_use_seller_endpoints():
    client = make_client()
    assert_error(client.get(SALES), 403, "NOT_AUTHENTICATED")
    assert_error(
        client.post("/api/v1/media/upload-signature/", {}, format="json"), 403, "NOT_AUTHENTICATED"
    )


def test_non_seller_gets_not_a_seller(logged_client, user):
    assert_error(logged_client.get(SALES), 403, "NOT_A_SELLER")
    assert_error(logged_client.post(SALES, payload(), format="json"), 403, "NOT_A_SELLER")


# --- Flujo feliz -----------------------------------------------------------------------------


def test_create_list_and_retrieve_a_sale(seller_client):
    created = create_sale(seller_client)
    assert created["status"] == "DRAFT"
    assert created["phase"] is None  # un borrador no tiene fase
    assert created["items"] == []

    listed = seller_client.get(SALES).json()
    assert [sale["id"] for sale in listed] == [created["id"]]

    detail = seller_client.get(sale_url(created["id"]))
    assert detail.status_code == 200
    assert detail.json()["title"] == "Venta de brownies"


def test_list_can_filter_by_status_and_rejects_unknown_status(seller_client):
    create_sale(seller_client)
    assert len(seller_client.get(SALES, {"status": "DRAFT"}).json()) == 1
    assert seller_client.get(SALES, {"status": "PUBLISHED"}).json() == []
    assert_error(seller_client.get(SALES, {"status": "NOPE"}), 400, "VALIDATION_ERROR")


def test_create_sale_validates_format(seller_client):
    body = assert_error(
        seller_client.post(SALES, payload(accepted_payment_methods=["BITCOIN"]), format="json"),
        400,
        "VALIDATION_ERROR",
    )
    assert "accepted_payment_methods" in body["details"]
    assert_error(
        seller_client.post(SALES, payload(accepted_payment_methods=[]), format="json"),
        400,
        "VALIDATION_ERROR",
    )


def test_create_sale_with_end_before_start_returns_domain_error(seller_client):
    now = timezone.now()
    response = seller_client.post(
        SALES,
        payload(starts_at=(now + timedelta(hours=3)).isoformat(), ends_at=now.isoformat()),
        format="json",
    )
    assert_error(response, 400, "SALE_INVALID_SCHEDULE")


def test_patch_sale_updates_fields(seller_client):
    sale = create_sale(seller_client)
    response = seller_client.patch(sale_url(sale["id"]), {"title": "Otro título"}, format="json")
    assert response.status_code == 200, response.content
    assert response.json()["title"] == "Otro título"


def test_full_lifecycle_publish_adjust_stock_and_cancel(seller_client):
    sale = create_sale(seller_client)

    # Publicar sin productos falla.
    assert_error(seller_client.post(sale_url(sale["id"], "publish/")), 409, "SALE_REQUIRES_ITEMS")

    item = seller_client.post(sale_url(sale["id"], "items/"), ITEM, format="json")
    assert item.status_code == 201, item.content
    item_id = item.json()["id"]
    assert item.json()["available_stock"] == 10

    published = seller_client.post(sale_url(sale["id"], "publish/"))
    assert published.status_code == 200, published.content
    assert published.json()["status"] == "PUBLISHED"
    assert published.json()["phase"] == "UPCOMING"
    assert len(published.json()["items"]) == 1

    # En venta publicada el stock no se edita directo.
    assert_error(
        seller_client.patch(
            sale_url(sale["id"], f"items/{item_id}/"), {"initial_stock": 99}, format="json"
        ),
        409,
        "STOCK_EDIT_REQUIRES_DELTA",
    )
    adjusted = seller_client.post(
        sale_url(sale["id"], f"items/{item_id}/adjust-stock/"), {"delta": -3}, format="json"
    )
    assert adjusted.status_code == 200, adjusted.content
    assert (adjusted.json()["initial_stock"], adjusted.json()["available_stock"]) == (7, 7)
    assert_error(
        seller_client.post(
            sale_url(sale["id"], f"items/{item_id}/adjust-stock/"), {"delta": -50}, format="json"
        ),
        409,
        "INSUFFICIENT_STOCK",
    )

    cancelled = seller_client.post(sale_url(sale["id"], "cancel/"))
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
    assert cancelled.json()["phase"] is None


def test_duplicate_returns_a_new_draft(seller_client):
    sale = create_sale(seller_client)
    seller_client.post(sale_url(sale["id"], "items/"), ITEM, format="json")

    response = seller_client.post(sale_url(sale["id"], "duplicate/"))

    assert response.status_code == 201, response.content
    clone = response.json()
    assert clone["id"] != sale["id"]
    assert clone["cloned_from"] == sale["id"]
    assert clone["status"] == "DRAFT"
    assert len(clone["items"]) == 1


def test_item_crud_over_http(seller_client):
    sale = create_sale(seller_client)
    created = seller_client.post(sale_url(sale["id"], "items/"), ITEM, format="json").json()

    listed = seller_client.get(sale_url(sale["id"], "items/")).json()
    assert [i["id"] for i in listed] == [created["id"]]

    patched = seller_client.patch(
        sale_url(sale["id"], f"items/{created['id']}/"), {"name": "Brownie XL"}, format="json"
    )
    assert patched.status_code == 200 and patched.json()["name"] == "Brownie XL"

    deleted = seller_client.delete(sale_url(sale["id"], f"items/{created['id']}/"))
    assert deleted.status_code == 204
    assert seller_client.get(sale_url(sale["id"], "items/")).json() == []


def test_item_validates_format(seller_client):
    sale = create_sale(seller_client)
    for bad in ({**ITEM, "unit_price": "0"}, {**ITEM, "initial_stock": 0}, {"name": "x"}):
        assert_error(
            seller_client.post(sale_url(sale["id"], "items/"), bad, format="json"),
            400,
            "VALIDATION_ERROR",
        )


# --- Propiedad estricta: el vendedor B no toca nada del vendedor A ---------------------------


@pytest.fixture
def owned(seller_client):
    """Una venta publicada con un producto, propiedad del vendedor A."""
    sale = create_sale(seller_client)
    item = seller_client.post(sale_url(sale["id"], "items/"), ITEM, format="json").json()
    seller_client.post(sale_url(sale["id"], "publish/"))
    return sale["id"], item["id"]


def test_other_seller_gets_404_on_every_endpoint(other_seller_client, owned):
    sale_id, item_id = owned
    client = other_seller_client
    requests = [
        client.get(sale_url(sale_id)),
        client.patch(sale_url(sale_id), {"title": "x"}, format="json"),
        client.post(sale_url(sale_id, "publish/")),
        client.post(sale_url(sale_id, "cancel/")),
        client.post(sale_url(sale_id, "duplicate/")),
        client.get(sale_url(sale_id, "items/")),
        client.post(sale_url(sale_id, "items/"), ITEM, format="json"),
        client.patch(sale_url(sale_id, f"items/{item_id}/"), {"name": "x"}, format="json"),
        client.delete(sale_url(sale_id, f"items/{item_id}/")),
        client.post(
            sale_url(sale_id, f"items/{item_id}/adjust-stock/"), {"delta": 1}, format="json"
        ),
    ]
    for response in requests:
        assert_error(response, 404, "NOT_FOUND")

    sale = ScheduledSale.objects.get(pk=sale_id)
    assert sale.status == SaleStatus.PUBLISHED
    assert sale.title == "Venta de brownies"
    assert sale.items.get().available_stock == 10


def test_other_seller_list_does_not_include_foreign_sales(other_seller_client, owned):
    assert other_seller_client.get(SALES).json() == []
