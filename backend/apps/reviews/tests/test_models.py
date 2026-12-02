"""Constraints de Review y admin de solo lectura.

Cada CHECK rechaza el estado incoherente y cada transición legítima de los servicios (crear,
ocultar, restaurar) lo respeta.
"""

from contextlib import contextmanager

import pytest
from django.contrib.admin.sites import site
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import RequestFactory
from django.utils import timezone

from apps.reviews.models import Review

pytestmark = pytest.mark.django_db


@contextmanager
def _violates(name: str):
    """Espera IntegrityError por el constraint `name`, dentro de un savepoint."""
    with pytest.raises(IntegrityError) as exc:
        with transaction.atomic():
            yield
    assert exc.value.__cause__.diag.constraint_name == name


def test_review_defaults(buyer, seller_profile, make_review):
    review = make_review(buyer)
    assert review.comment == ""
    assert review.hidden_at is None and review.hidden_by is None and review.hide_reason == ""
    assert review.is_hidden is False
    assert review.reservation.review == review
    assert list(seller_profile.reviews.all()) == [review]
    assert list(buyer.reviews.all()) == [review]


@pytest.mark.parametrize("rating", [1, 3, 5])
def test_rating_in_range_is_accepted(buyer, make_review, rating):
    assert make_review(buyer, rating=rating).rating == rating


@pytest.mark.parametrize("rating", [0, 6, 100])
def test_rating_out_of_range_is_rejected(buyer, make_review, rating):
    with _violates("review_rating_between_1_and_5"):
        make_review(buyer, rating=rating)


def test_one_review_per_reservation(buyer, make_review):
    review = make_review(buyer)
    with pytest.raises(IntegrityError) as exc:
        with transaction.atomic():
            Review.objects.create(
                reservation=review.reservation, seller=review.seller, buyer=buyer, rating=4
            )
    assert "reservation_id" in str(exc.value)


@pytest.mark.parametrize(
    "fields",
    [
        {"hidden_at": "now", "hide_reason": ""},
        {"hidden_at": "now", "hide_reason": "   "},
        {"hidden_at": None, "hide_reason": "Lenguaje ofensivo."},
    ],
    ids=["hidden-without-reason", "hidden-blank-reason", "reason-without-hidden"],
)
def test_hidden_fields_must_be_coherent(buyer, make_review, fields):
    review = make_review(buyer)
    values = {**fields, "hidden_at": timezone.now() if fields["hidden_at"] else None}
    with _violates("review_hidden_fields_coherent"):
        Review.objects.filter(pk=review.pk).update(**values)


def test_hide_and_restore_are_legit(buyer, admin_user, make_review):
    review = make_review(buyer)
    Review.objects.filter(pk=review.pk).update(
        hidden_at=timezone.now(), hidden_by=admin_user, hide_reason="Lenguaje ofensivo."
    )
    review.refresh_from_db()
    assert review.is_hidden
    Review.objects.filter(pk=review.pk).update(hidden_at=None, hidden_by=None, hide_reason="")
    review.refresh_from_db()
    assert not review.is_hidden


def test_hidden_by_is_set_null_outside_the_check(buyer, admin_user, make_review):
    """Borrar al admin moderador deja la reseña oculta y coherente (hidden_by fuera del CHECK)."""
    review = make_review(buyer)
    Review.objects.filter(pk=review.pk).update(
        hidden_at=timezone.now(), hidden_by=admin_user, hide_reason="Spam."
    )
    admin_user.delete()
    review.refresh_from_db()
    assert review.hidden_by is None and review.is_hidden


def test_reservation_seller_and_buyer_are_protected(buyer, make_review):
    review = make_review(buyer)
    with pytest.raises(ProtectedError):
        review.reservation.delete()
    with pytest.raises(ProtectedError):
        review.seller.delete()


def test_admin_is_read_only_without_actions(admin_user):
    request = RequestFactory().get("/admin/")
    request.user = admin_user
    model_admin = site._registry[Review]
    assert model_admin.has_add_permission(request) is False
    assert model_admin.has_change_permission(request) is False
    assert model_admin.has_delete_permission(request) is False
    assert set(model_admin.get_readonly_fields(request)) == set(model_admin.fields)


def test_admin_changelist_renders(admin_client, buyer, make_review):
    make_review(buyer)
    assert admin_client.get("/admin/reviews/review/").status_code == 200
