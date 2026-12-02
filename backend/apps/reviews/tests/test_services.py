"""reviews.services: create_review, moderate_review y recalculate_seller_rating."""

import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.core.models import AuditLog
from apps.reservations.models import ReservationStatus
from apps.reviews import services
from apps.reviews.models import Review
from apps.reviews.tests.conftest import _make_buyer

pytestmark = pytest.mark.django_db


def _code(excinfo) -> str:
    return excinfo.value.code


def _rating(profile) -> tuple[Decimal, int]:
    profile.refresh_from_db()
    return profile.avg_rating, profile.reviews_count


def _backdate(review, *, days: float) -> Review:
    Review.objects.filter(pk=review.pk).update(created_at=timezone.now() - timedelta(days=days))
    review.refresh_from_db()
    return review


# --- create_review: camino feliz -------------------------------------------------------------


def test_create_review_persists_and_updates_reputation(buyer, seller_profile, make_delivered):
    reservation = make_delivered(buyer)

    review = services.create_review(buyer, reservation.id, rating=4, comment="  Muy rico.  ")

    assert review.reservation == reservation
    assert review.seller == seller_profile and review.buyer == buyer
    assert review.rating == 4 and review.comment == "Muy rico."
    assert review.hidden_at is None
    assert _rating(seller_profile) == (Decimal("4.00"), 1)
    log = AuditLog.objects.get(entity_id=review.id)
    assert log.action == "REVIEW_CREATED" and log.actor == buyer
    assert log.metadata == {
        "reservation_id": str(reservation.id),
        "seller_id": str(seller_profile.id),
        "rating": 4,
    }


def test_comment_is_optional(buyer, make_delivered):
    review = services.create_review(buyer, make_delivered(buyer).id, rating=5)
    assert review.comment == ""


def test_average_is_rounded_half_up_to_two_decimals(seller_profile, make_delivered):
    """4 + 5 + 5 = 14/3 = 4.666… → 4.67; con 1 + 2 = 1.5 → 1.50."""
    for index, rating in enumerate((4, 5, 5)):
        buyer = _make_buyer(f"rater{index}@example.com")
        services.create_review(buyer, make_delivered(buyer).id, rating=rating)
    assert _rating(seller_profile) == (Decimal("4.67"), 3)


def test_average_rounding_half_up_boundary(seller_profile, make_delivered):
    """Ocho reseñas: 5×5 + 3×4 = 37/8 = 4.625 → 4.63 (ROUND_HALF_UP, no banker's rounding)."""
    for index, rating in enumerate((5, 5, 5, 5, 5, 4, 4, 4)):
        buyer = _make_buyer(f"half{index}@example.com")
        services.create_review(buyer, make_delivered(buyer).id, rating=rating)
    assert _rating(seller_profile) == (Decimal("4.63"), 8)


# --- create_review: guardias -----------------------------------------------------------------


def test_foreign_reservation_is_not_found(buyer, other_buyer, make_delivered):
    reservation = make_delivered(other_buyer)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, reservation.id, rating=5)
    assert _code(exc) == "NOT_FOUND" and exc.value.status_code == 404
    assert not Review.objects.exists()


def test_unknown_reservation_is_not_found(buyer):
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, uuid.uuid4(), rating=5)
    assert _code(exc) == "NOT_FOUND"


@pytest.mark.parametrize(
    "status",
    [
        ReservationStatus.CONFIRMED,
        ReservationStatus.CANCELLED_BY_BUYER,
        ReservationStatus.NO_SHOW,
    ],
)
def test_only_delivered_reservations_can_be_reviewed(buyer, make_delivered, status):
    fields = {"status": status}
    reservation = make_delivered(buyer, **fields)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, reservation.id, rating=5)
    assert _code(exc) == "RESERVATION_NOT_DELIVERED" and exc.value.status_code == 409


def test_cancelled_by_seller_cannot_be_reviewed(buyer, make_delivered):
    reservation = make_delivered(buyer, status=ReservationStatus.CANCELLED_BY_SELLER)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, reservation.id, rating=5)
    assert _code(exc) == "RESERVATION_NOT_DELIVERED"


def test_second_review_of_same_reservation_is_rejected(buyer, seller_profile, make_delivered):
    reservation = make_delivered(buyer)
    services.create_review(buyer, reservation.id, rating=5)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, reservation.id, rating=1)
    assert _code(exc) == "REVIEW_ALREADY_EXISTS" and exc.value.status_code == 409
    assert _rating(seller_profile) == (Decimal("5.00"), 1)


def test_already_reviewed_wins_over_cooldown_even_years_later(buyer, make_delivered):
    reservation = make_delivered(buyer)
    _backdate(services.create_review(buyer, reservation.id, rating=5), days=400)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, reservation.id, rating=5)
    assert _code(exc) == "REVIEW_ALREADY_EXISTS"


def test_seller_cooldown_blocks_second_reservation_of_same_seller(
    buyer, seller_profile, make_delivered
):
    first = services.create_review(buyer, make_delivered(buyer).id, rating=5)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, make_delivered(buyer).id, rating=1)
    assert _code(exc) == "SELLER_COOLDOWN_30D" and exc.value.status_code == 409
    expected = (first.created_at + timedelta(days=30)).isoformat()
    assert exc.value.details == {"cooldown_until": expected}
    assert _rating(seller_profile) == (Decimal("5.00"), 1)


def test_cooldown_is_per_seller(buyer, seller_profile, other_seller_profile, make_delivered):
    services.create_review(buyer, make_delivered(buyer).id, rating=5)
    review = services.create_review(
        buyer, make_delivered(buyer, seller=other_seller_profile).id, rating=3
    )
    assert review.seller == other_seller_profile
    assert _rating(other_seller_profile) == (Decimal("3.00"), 1)


def test_cooldown_expires_after_30_days(buyer, seller_profile, make_delivered):
    first = services.create_review(buyer, make_delivered(buyer).id, rating=5)
    _backdate(first, days=29.9)
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, make_delivered(buyer).id, rating=1)
    assert _code(exc) == "SELLER_COOLDOWN_30D"

    _backdate(first, days=30.01)
    services.create_review(buyer, make_delivered(buyer).id, rating=1)
    assert _rating(seller_profile) == (Decimal("3.00"), 2)


def test_hidden_review_still_counts_for_cooldown(buyer, admin_user, make_delivered):
    first = services.create_review(buyer, make_delivered(buyer).id, rating=1)
    services.moderate_review(first.id, admin_user=admin_user, hidden=True, reason="Ofensiva.")
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, make_delivered(buyer).id, rating=5)
    assert _code(exc) == "SELLER_COOLDOWN_30D"


def test_seller_cannot_review_own_sale(seller_profile, make_delivered):
    """Defensa en profundidad: create_reservation ya impide reservar en la venta propia."""
    seller_user = seller_profile.user
    reservation = make_delivered(seller_user)
    with pytest.raises(DomainError) as exc:
        services.create_review(seller_user, reservation.id, rating=5)
    assert _code(exc) == "CANNOT_REVIEW_OWN_SALE" and exc.value.status_code == 403
    assert not Review.objects.exists()


@pytest.mark.parametrize("rating", [0, 6, -1, "5", 4.5, None, True])
def test_invalid_rating_is_a_validation_error(buyer, make_delivered, rating):
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, make_delivered(buyer).id, rating=rating)
    assert _code(exc) == "VALIDATION_ERROR" and "rating" in exc.value.details


def test_comment_longer_than_500_is_rejected(buyer, make_delivered):
    with pytest.raises(DomainError) as exc:
        services.create_review(buyer, make_delivered(buyer).id, rating=5, comment="x" * 501)
    assert _code(exc) == "VALIDATION_ERROR" and "comment" in exc.value.details


# --- moderate_review -------------------------------------------------------------------------


@pytest.fixture
def two_reviews(seller_profile, make_delivered):
    """Reseñas de 5 y 1 sobre el mismo vendedor (promedio 3.00)."""
    happy, angry = _make_buyer("feliz@example.com"), _make_buyer("molesto@example.com")
    good = services.create_review(happy, make_delivered(happy).id, rating=5)
    bad = services.create_review(angry, make_delivered(angry).id, rating=1)
    assert _rating(seller_profile) == (Decimal("3.00"), 2)
    return good, bad


def test_hide_excludes_review_from_reputation(seller_profile, admin_user, two_reviews):
    _, bad = two_reviews
    review = services.moderate_review(
        bad.id, admin_user=admin_user, hidden=True, reason="  Lenguaje ofensivo. "
    )
    assert review.hidden_at is not None and review.hidden_by == admin_user
    assert review.hide_reason == "Lenguaje ofensivo."
    assert _rating(seller_profile) == (Decimal("5.00"), 1)
    log = AuditLog.objects.filter(entity_id=bad.id).latest("created_at")
    assert log.action == "REVIEW_HIDDEN" and log.actor == admin_user
    assert log.metadata == {"seller_id": str(seller_profile.id), "reason": "Lenguaje ofensivo."}


def test_restore_clears_moderation_and_recounts(seller_profile, admin_user, two_reviews):
    _, bad = two_reviews
    services.moderate_review(bad.id, admin_user=admin_user, hidden=True, reason="Ofensiva.")
    review = services.moderate_review(
        bad.id, admin_user=admin_user, hidden=False, reason="Apelación aceptada."
    )
    assert review.hidden_at is None and review.hidden_by is None and review.hide_reason == ""
    assert _rating(seller_profile) == (Decimal("3.00"), 2)
    log = AuditLog.objects.filter(entity_id=bad.id).latest("created_at")
    assert log.action == "REVIEW_RESTORED"
    assert log.metadata["reason"] == "Apelación aceptada."


def test_hiding_every_review_resets_reputation_to_zero(seller_profile, admin_user, two_reviews):
    for review in two_reviews:
        services.moderate_review(review.id, admin_user=admin_user, hidden=True, reason="Spam.")
    assert _rating(seller_profile) == (Decimal("0.00"), 0)


def test_hide_twice_is_a_conflict(admin_user, two_reviews):
    _, bad = two_reviews
    services.moderate_review(bad.id, admin_user=admin_user, hidden=True, reason="Spam.")
    with pytest.raises(DomainError) as exc:
        services.moderate_review(bad.id, admin_user=admin_user, hidden=True, reason="Otra vez.")
    assert _code(exc) == "REVIEW_ALREADY_HIDDEN" and exc.value.status_code == 409


def test_restore_visible_review_is_a_conflict(admin_user, two_reviews):
    good, _ = two_reviews
    with pytest.raises(DomainError) as exc:
        services.moderate_review(good.id, admin_user=admin_user, hidden=False, reason="Nada.")
    assert _code(exc) == "REVIEW_NOT_HIDDEN"


@pytest.mark.parametrize("hidden", [True, False])
@pytest.mark.parametrize("reason", ["", "   ", None])
def test_moderation_reason_is_required(admin_user, two_reviews, hidden, reason):
    _, bad = two_reviews
    with pytest.raises(DomainError) as exc:
        services.moderate_review(bad.id, admin_user=admin_user, hidden=hidden, reason=reason)
    assert _code(exc) == "MODERATION_REASON_REQUIRED"


def test_moderation_reason_max_length(admin_user, two_reviews):
    _, bad = two_reviews
    with pytest.raises(DomainError) as exc:
        services.moderate_review(bad.id, admin_user=admin_user, hidden=True, reason="x" * 501)
    assert _code(exc) == "VALIDATION_ERROR"


def test_only_staff_can_moderate(buyer, two_reviews):
    _, bad = two_reviews
    with pytest.raises(DomainError) as exc:
        services.moderate_review(bad.id, admin_user=buyer, hidden=True, reason="Spam.")
    assert _code(exc) == "PERMISSION_DENIED" and exc.value.status_code == 403
    bad.refresh_from_db()
    assert bad.hidden_at is None


def test_moderate_unknown_review_is_not_found(admin_user):
    with pytest.raises(DomainError) as exc:
        services.moderate_review(uuid.uuid4(), admin_user=admin_user, hidden=True, reason="x")
    assert _code(exc) == "NOT_FOUND"


# --- recalculate_seller_rating ---------------------------------------------------------------


def test_recalculate_repairs_drifted_counters(seller_profile, make_review):
    """El helper es la única fuente de verdad: recalcula desde las filas, no por incrementos."""
    make_review(_make_buyer("x1@example.com"), rating=2)
    make_review(_make_buyer("x2@example.com"), rating=3)
    make_review(
        _make_buyer("x3@example.com"),
        rating=5,
        hidden_at=timezone.now(),
        hide_reason="Spam.",
    )
    seller_profile.avg_rating, seller_profile.reviews_count = Decimal("9.99"), 42
    seller_profile.save(update_fields=["avg_rating", "reviews_count"])

    services.recalculate_seller_rating(seller_profile)
    assert _rating(seller_profile) == (Decimal("2.50"), 2)
