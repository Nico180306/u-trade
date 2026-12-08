"""can_review / review_ineligibility_reason en GET /reservations/me/ y GET /reservations/{id}/.

- Cada motivo (NOT_DELIVERED → ALREADY_REVIEWED → SELLER_COOLDOWN_30D → null), con las ocultas
  contando para el cooldown.
- Cero N+1: el número de consultas es el mismo con 1 y con 5 reservas (anotaciones Exists /
  Subquery en la misma consulta de reservas).
- Pureza del GET: ninguna escritura.
- Los literales del serializer coinciden con ReviewIneligibilityReason (fuente de verdad).
"""

from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.reservations.models import ReservationStatus
from apps.reservations.serializers import REVIEW_INELIGIBILITY_REASONS
from apps.reviews import services
from apps.reviews.models import Review
from apps.reviews.selectors import ReviewIneligibilityReason
from apps.reviews.tests.conftest import _make_seller

pytestmark = pytest.mark.django_db

ME = "/api/v1/reservations/me/"


def detail(reservation) -> str:
    return f"/api/v1/reservations/{reservation.id}/"


def eligibility(payload) -> tuple[bool, str | None]:
    return payload["can_review"], payload["review_ineligibility_reason"]


def by_id(response) -> dict:
    return {item["id"]: item for item in response.json()["results"]}


def test_serializer_literals_match_the_source_enum():
    assert set(REVIEW_INELIGIBILITY_REASONS) == set(ReviewIneligibilityReason.values)


def test_delivered_without_review_can_be_reviewed(buyer, buyer_client, make_delivered):
    reservation = make_delivered(buyer)
    response = buyer_client.get(detail(reservation))
    assert response.status_code == 200
    assert eligibility(response.json()) == (True, None)
    assert eligibility(by_id(buyer_client.get(ME))[str(reservation.id)]) == (True, None)


@pytest.mark.parametrize(
    "status",
    [
        ReservationStatus.CONFIRMED,
        ReservationStatus.CANCELLED_BY_BUYER,
        ReservationStatus.CANCELLED_BY_SELLER,
        ReservationStatus.NO_SHOW,
    ],
)
def test_not_delivered(buyer, buyer_client, make_delivered, status):
    reservation = make_delivered(buyer, status=status)
    assert eligibility(buyer_client.get(detail(reservation)).json()) == (False, "NOT_DELIVERED")


def test_already_reviewed(buyer, buyer_client, make_delivered):
    reservation = make_delivered(buyer)
    services.create_review(buyer, reservation.id, rating=5)
    assert eligibility(buyer_client.get(detail(reservation)).json()) == (
        False,
        "ALREADY_REVIEWED",
    )


def test_seller_cooldown_on_other_reservation_of_same_seller(
    buyer, buyer_client, other_seller_profile, make_delivered
):
    reviewed = make_delivered(buyer)
    services.create_review(buyer, reviewed.id, rating=5)
    same_seller = make_delivered(buyer)
    other_seller = make_delivered(buyer, seller=other_seller_profile)

    items = by_id(buyer_client.get(ME))

    assert eligibility(items[str(reviewed.id)]) == (False, "ALREADY_REVIEWED")
    assert eligibility(items[str(same_seller.id)]) == (False, "SELLER_COOLDOWN_30D")
    assert eligibility(items[str(other_seller.id)]) == (True, None)


def test_hidden_review_still_triggers_cooldown(buyer, buyer_client, admin_user, make_delivered):
    review = services.create_review(buyer, make_delivered(buyer).id, rating=1)
    services.moderate_review(review.id, admin_user=admin_user, hidden=True, reason="Ofensiva.")
    pending = make_delivered(buyer)
    assert eligibility(buyer_client.get(detail(pending)).json()) == (
        False,
        "SELLER_COOLDOWN_30D",
    )


def test_cooldown_expires_after_30_days(buyer, buyer_client, make_delivered):
    review = services.create_review(buyer, make_delivered(buyer).id, rating=5)
    pending = make_delivered(buyer)
    Review.objects.filter(pk=review.pk).update(created_at=timezone.now() - timedelta(days=31))
    assert eligibility(buyer_client.get(detail(pending)).json()) == (True, None)


def test_other_buyers_reviews_do_not_affect_eligibility(
    buyer, other_buyer, buyer_client, make_delivered
):
    services.create_review(other_buyer, make_delivered(other_buyer).id, rating=5)
    mine = make_delivered(buyer)
    assert eligibility(buyer_client.get(detail(mine)).json()) == (True, None)


def test_eligibility_agrees_with_create_review(buyer, buyer_client, make_delivered):
    """Lo que el GET informa como reseñable, el servicio lo acepta; y viceversa."""
    first, second = make_delivered(buyer), make_delivered(buyer)
    assert eligibility(buyer_client.get(detail(first)).json()) == (True, None)
    services.create_review(buyer, first.id, rating=4)
    assert eligibility(buyer_client.get(detail(second)).json())[0] is False


# --- Cero N+1 y pureza -----------------------------------------------------------------------


def _mixed_reservations(buyer, make_delivered, count: int):
    """`count` reservas de vendedores distintos, con y sin reseña, entregadas y no."""
    created = []
    for index in range(count):
        seller = _make_seller(f"n1-{count}-{index}@example.com", f"Vendedor {index}")
        status = ReservationStatus.DELIVERED if index % 3 else ReservationStatus.CONFIRMED
        reservation = make_delivered(buyer, seller=seller, status=status)
        if status == ReservationStatus.DELIVERED and index % 2:
            services.create_review(buyer, reservation.id, rating=4)
        created.append(reservation)
    return created


def _queries(client, url) -> list[str]:
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(url)
    assert response.status_code == 200
    return [query["sql"] for query in ctx.captured_queries]


def test_my_reservations_query_count_is_constant(buyer, buyer_client, make_delivered):
    _mixed_reservations(buyer, make_delivered, 1)
    with_one = _queries(buyer_client, ME)
    assert len(buyer_client.get(ME).json()["results"]) == 1

    _mixed_reservations(buyer, make_delivered, 4)
    with_five = _queries(buyer_client, ME)
    assert len(buyer_client.get(ME).json()["results"]) == 5

    assert len(with_one) == len(with_five), (with_one, with_five)
    # Sesión + usuario + reservas (con vendedor y elegibilidad anotada) + ítems prefetch.
    assert len(with_five) == 4, with_five


def test_reservation_detail_query_count_is_fixed(buyer, buyer_client, make_delivered):
    reservation = _mixed_reservations(buyer, make_delivered, 5)[1]
    queries = _queries(buyer_client, detail(reservation))
    assert len(queries) == 4, queries


def test_get_endpoints_do_not_write(buyer, buyer_client, make_delivered):
    reservation = _mixed_reservations(buyer, make_delivered, 3)[1]
    for url in (ME, detail(reservation)):
        writes = [
            sql
            for sql in _queries(buyer_client, url)
            if sql.lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE"))
        ]
        assert writes == [], writes
