"""Integración con accounts.anonymize_user_account: primero se cancelan las reservas del
comprador y después corre la lógica de vendedor existente (añadido H)."""

from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone

from apps.accounts.services import ANONYMIZED_FULL_NAME, anonymize_user_account
from apps.core.exceptions import DomainError
from apps.penalties import services as penalty_services
from apps.penalties.models import UserPenaltyStrike
from apps.reservations.models import ACCOUNT_DELETED_REASON, Reservation, ReservationStatus
from apps.reservations.tests.conftest import (
    active_sale_times,
    assert_stock_invariant,
    audit_actions_for,
    reserve,
)
from apps.sales.models import SaleStatus
from apps.sellers.models import SellerProfile

pytestmark = pytest.mark.django_db


def _status(reservation) -> str:
    return Reservation.objects.values_list("status", flat=True).get(pk=reservation.pk)


def test_anonymizing_a_buyer_cancels_their_reservations(
    buyer,
    other_buyer,
    seller_profile,
    active_sale,
    brownie,
    make_sale,
    make_item,
    django_capture_on_commit_callbacks,
):
    other_sale = make_sale(seller_profile, **active_sale_times())
    other_item = make_item(other_sale)
    first, _ = reserve(buyer, active_sale, [(brownie, 2)])
    second, _ = reserve(buyer, other_sale, [(other_item, 3)])
    foreign, _ = reserve(other_buyer, active_sale, [(brownie, 1)])
    mail.outbox.clear()

    with django_capture_on_commit_callbacks(execute=True):
        anonymize_user_account(buyer)

    for reservation in (first, second):
        reservation.refresh_from_db()
        assert reservation.status == ReservationStatus.CANCELLED_BY_BUYER
        assert reservation.cancellation_reason == ACCOUNT_DELETED_REASON
        assert audit_actions_for(reservation.id)[-1] == "RESERVATION_CANCELLED_ACCOUNT_DELETED"
    assert _status(foreign) == ReservationStatus.CONFIRMED
    assert_stock_invariant(brownie, other_item)
    brownie.refresh_from_db()
    other_item.refresh_from_db()
    assert (brownie.available_stock, other_item.available_stock) == (9, 10)
    assert mail.outbox == []  # sin correo: el email se anonimiza en la misma transacción

    buyer.refresh_from_db()
    assert buyer.is_active is False and buyer.full_name == ANONYMIZED_FULL_NAME


def test_seller_with_active_sales_gets_409_and_reservations_are_rolled_back(
    seller_profile, other_seller_profile, make_sale, make_item
):
    """El vendedor también compra en otra venta: el 409 revierte la cancelación de su reserva."""
    seller_user = other_seller_profile.user
    seller_user.email_verified_at = timezone.now()
    seller_user.save(update_fields=["email_verified_at"])
    make_sale(other_seller_profile, status=SaleStatus.PUBLISHED)  # su venta próxima bloquea
    sale = make_sale(seller_profile, **active_sale_times())
    item = make_item(sale)
    reservation, _ = reserve(seller_user, sale, [(item, 2)])

    with pytest.raises(DomainError) as exc:
        anonymize_user_account(seller_user)

    assert (exc.value.code, exc.value.status_code) == ("SELLER_HAS_ACTIVE_SALES", 409)
    assert _status(reservation) == ReservationStatus.CONFIRMED
    item.refresh_from_db()
    assert item.available_stock == 8
    assert SellerProfile.objects.get(pk=other_seller_profile.pk).is_active is True
    seller_user.refresh_from_db()
    assert seller_user.is_active is True


def test_seller_without_active_sales_cancels_reservations_and_deactivates_profile(
    seller_profile, other_seller_profile, make_sale, make_item
):
    seller_user = other_seller_profile.user
    seller_user.email_verified_at = timezone.now()
    seller_user.save(update_fields=["email_verified_at"])
    now = timezone.now()
    make_sale(  # venta propia ya cerrada: no bloquea
        other_seller_profile,
        status=SaleStatus.PUBLISHED,
        starts_at=now - timedelta(hours=6),
        ends_at=now - timedelta(hours=3),
    )
    sale = make_sale(seller_profile, **active_sale_times())
    item = make_item(sale)
    reservation, _ = reserve(seller_user, sale, [(item, 2)])

    anonymize_user_account(seller_user)

    assert _status(reservation) == ReservationStatus.CANCELLED_BY_BUYER
    item.refresh_from_db()
    assert item.available_stock == 10
    profile = SellerProfile.objects.get(pk=other_seller_profile.pk)
    assert profile.is_active is False and profile.contact_phone == ""
    seller_user.refresh_from_db()
    assert seller_user.is_active is False


def test_anonymizing_a_user_without_reservations_still_works(buyer):
    anonymize_user_account(buyer)
    buyer.refresh_from_db()
    assert buyer.is_active is False


# --- Penalizaciones: la anonimización materializa antes de cancelar --------------------------


def _closed_sale(make_sale, seller):
    ends_at = timezone.now() - timedelta(hours=2, minutes=1)
    return make_sale(
        seller, status=SaleStatus.PUBLISHED, starts_at=ends_at - timedelta(hours=2), ends_at=ends_at
    )


def test_anonymizing_materializes_closed_sale_no_shows_before_cancelling(
    buyer,
    seller_profile,
    active_sale,
    brownie,
    make_sale,
    make_item,
    make_reservation,
    django_capture_on_commit_callbacks,
):
    closed_sale = _closed_sale(make_sale, seller_profile)
    closed_item = make_item(closed_sale)
    # La reserva viva va primero: create_reservation materializa las vencidas del comprador.
    live, _ = reserve(buyer, active_sale, [(brownie, 3)])
    closed = make_reservation(closed_sale, buyer, [(closed_item, 2)])
    mail.outbox.clear()

    with django_capture_on_commit_callbacks(execute=True):
        anonymize_user_account(buyer)

    closed.refresh_from_db()
    live.refresh_from_db()
    closed_item.refresh_from_db()
    brownie.refresh_from_db()
    assert closed.status == ReservationStatus.NO_SHOW
    assert UserPenaltyStrike.objects.filter(reservation=closed, user=buyer).count() == 1
    assert closed_item.available_stock == closed_item.initial_stock - 2  # sin restaurar
    assert live.status == ReservationStatus.CANCELLED_BY_BUYER
    assert live.cancellation_reason == ACCOUNT_DELETED_REASON
    assert brownie.available_stock == brownie.initial_stock  # restaurado
    assert audit_actions_for(closed.id) == ["NO_SHOW_MATERIALIZED"]
    assert_stock_invariant(closed_item, brownie)
    assert mail.outbox == []  # ni aviso de strike ni de cuenta eliminada


def test_anonymization_rollback_also_reverts_materialization(
    seller_profile,
    other_seller_profile,
    active_sale,
    make_sale,
    make_item,
    make_reservation,
    monkeypatch,
):
    """SELLER_HAS_ACTIVE_SALES revierte también la materialización: el cron la hará después."""
    seller_user = seller_profile.user
    closed_sale = _closed_sale(make_sale, other_seller_profile)
    closed = make_reservation(closed_sale, seller_user, [(make_item(closed_sale), 1)])
    real = penalty_services.materialize_no_shows
    summaries = []

    def spy(**kwargs):
        summaries.append((kwargs, real(**kwargs)))
        return summaries[-1][1]

    monkeypatch.setattr(penalty_services, "materialize_no_shows", spy)

    with pytest.raises(DomainError) as exc:
        anonymize_user_account(seller_user)

    assert exc.value.code == "SELLER_HAS_ACTIVE_SALES"
    ((kwargs, summary),) = summaries
    assert kwargs == {"user_id": seller_user.id, "notify": False}
    assert summary["strikes_created"] == 1  # materializó y después se revirtió
    assert _status(closed) == ReservationStatus.CONFIRMED
    assert not UserPenaltyStrike.objects.exists()
