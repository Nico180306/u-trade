"""reservations.services.create_reservation: guardias, stock, snapshots, idempotencia y código."""

import re
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core import mail
from django.utils import timezone

from apps.core.email import EmailService
from apps.core.exceptions import DomainError
from apps.penalties.models import UserPenaltyStrike, UserSuspension
from apps.reservations import services
from apps.reservations.models import Reservation, ReservationItem, ReservationStatus
from apps.reservations.tests.conftest import (
    assert_stock_invariant,
    audit_actions_for,
    reserve,
)
from apps.sales.models import SaleItem, SaleStatus

pytestmark = pytest.mark.django_db

PUBLIC_CODE_RE = re.compile(r"^UT-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$")


def _error(exc_info) -> DomainError:
    return exc_info.value


def _stock(item) -> int:
    return SaleItem.objects.values_list("available_stock", flat=True).get(pk=item.pk)


# --- Camino feliz ----------------------------------------------------------------------------


def test_creates_confirmed_reservation_with_snapshots(buyer, active_sale, brownie, cookie):
    reservation, created = reserve(buyer, active_sale, [(brownie, 2), (cookie, 3)])

    assert created is True
    assert reservation.status == ReservationStatus.CONFIRMED
    assert reservation.sale_id == active_sale.id and reservation.buyer_id == buyer.id
    assert reservation.total_amount_snapshot == Decimal("5.25")  # 2*1.50 + 3*0.75
    assert PUBLIC_CODE_RE.match(reservation.public_code)
    lines = {
        line.sale_item_id: (line.item_name_snapshot, line.unit_price_snapshot, line.quantity)
        for line in reservation.items.all()
    }
    assert lines == {
        brownie.id: ("Brownie", Decimal("1.50"), 2),
        cookie.id: ("Cookie", Decimal("0.75"), 3),
    }
    assert (_stock(brownie), _stock(cookie)) == (8, 7)
    assert_stock_invariant(brownie, cookie)
    assert audit_actions_for(reservation.id) == ["RESERVATION_CREATED"]


def test_snapshots_do_not_follow_later_item_changes(buyer, active_sale, brownie):
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    SaleItem.objects.filter(pk=brownie.pk).update(name="Otro nombre", unit_price=Decimal("9.99"))
    line = reservation.items.get()
    assert (line.item_name_snapshot, line.unit_price_snapshot) == ("Brownie", Decimal("1.50"))


def test_reservation_allowed_in_upcoming_phase(buyer, published_sale, make_item):
    item = make_item(published_sale)
    reservation, created = reserve(buyer, published_sale, [(item, 1)])
    assert created and reservation.status == ReservationStatus.CONFIRMED


def test_confirmation_email_is_sent_only_after_commit(
    buyer, active_sale, brownie, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        reservation, _ = reserve(buyer, active_sale, [(brownie, 2)])
        assert mail.outbox == []
    email_callbacks = [
        cb
        for cb in callbacks
        if getattr(cb, "func", None) == EmailService.send_reservation_confirmed
    ]
    assert len(email_callbacks) == 1
    for callback in callbacks:
        callback()
    assert len(mail.outbox) == 1
    message = mail.outbox[0]
    assert message.to == [buyer.email]
    assert reservation.public_code in message.subject
    assert "2 x Brownie" in message.body and "$3.00" in message.body


def test_no_email_is_queued_when_the_reservation_fails(
    buyer, active_sale, make_item, django_capture_on_commit_callbacks
):
    item = make_item(active_sale, initial_stock=1, available_stock=1)
    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        with pytest.raises(DomainError):
            reserve(buyer, active_sale, [(item, 2)])
    assert callbacks == [] and mail.outbox == []


# --- Guardias del comprador ------------------------------------------------------------------


def test_unverified_email_is_rejected(buyer, active_sale, brownie):
    buyer.email_verified_at = None
    buyer.save(update_fields=["email_verified_at"])
    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(brownie, 1)])
    assert (_error(exc).code, _error(exc).status_code) == ("EMAIL_NOT_VERIFIED", 403)
    assert not Reservation.objects.exists() and _stock(brownie) == 10


# --- Penalizaciones (sin monkeypatch: suspensiones y strikes reales) -------------------------


@pytest.fixture
def overdue(seller_profile, make_sale, make_item, make_reservation):
    """Reserva CONFIRMED del comprador en una venta que terminó hace 2h01m (fase CLOSED)."""

    def _make(user):
        ends_at = timezone.now() - timedelta(hours=2, minutes=1)
        sale = make_sale(
            seller_profile,
            status=SaleStatus.PUBLISHED,
            starts_at=ends_at - timedelta(hours=2),
            ends_at=ends_at,
        )
        return make_reservation(sale, user, [(make_item(sale), 1)])

    return _make


def test_suspended_buyer_is_rejected_with_ends_at_and_without_side_effects(
    buyer, active_sale, brownie
):
    now = timezone.now()
    suspension = UserSuspension.objects.create(
        user=buyer, starts_at=now - timedelta(days=1), ends_at=now + timedelta(days=6)
    )
    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(brownie, 1)])
    assert (_error(exc).code, _error(exc).status_code) == ("USER_SUSPENDED", 403)
    assert _error(exc).details == {"ends_at": suspension.ends_at}
    assert not Reservation.objects.exists() and _stock(brownie) == 10


@pytest.mark.parametrize(
    "fields",
    [
        {"lifted_at": "now", "lift_reason": "Disputa aprobada."},
        {"ended": True},
        {"future": True},
    ],
)
def test_lifted_ended_or_future_suspension_does_not_block(buyer, active_sale, brownie, fields):
    now = timezone.now()
    starts_at = now - timedelta(days=1)
    if fields.get("ended"):
        starts_at = now - timedelta(days=8)
    if fields.get("future"):
        starts_at = now + timedelta(hours=1)
    extra = {}
    if fields.get("lifted_at"):
        extra = {"lifted_at": now, "lift_reason": fields["lift_reason"]}
    UserSuspension.objects.create(
        user=buyer, starts_at=starts_at, ends_at=starts_at + timedelta(days=7), **extra
    )
    reservation, created = reserve(buyer, active_sale, [(brownie, 1)])
    assert created and reservation.status == ReservationStatus.CONFIRMED


def test_lazy_materialization_suspends_buyer_in_the_same_request(
    buyer, active_sale, brownie, overdue
):
    """Sin cron: 2 reservas vencidas > 2 h → la 3.ª reserva materializa y responde 403."""
    first, second = overdue(buyer), overdue(buyer)

    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(brownie, 1)])

    assert (_error(exc).code, _error(exc).status_code) == ("USER_SUSPENDED", 403)
    suspension = UserSuspension.objects.get(user=buyer)
    assert _error(exc).details == {"ends_at": suspension.ends_at}
    for reservation in (first, second):
        reservation.refresh_from_db()
        assert reservation.status == ReservationStatus.NO_SHOW
    assert UserPenaltyStrike.objects.filter(user=buyer, suspension=suspension).count() == 2
    assert _stock(brownie) == 10


def test_single_pending_no_show_is_materialized_but_does_not_block(
    buyer, active_sale, brownie, overdue
):
    pending = overdue(buyer)
    reservation, created = reserve(buyer, active_sale, [(brownie, 1)])
    assert created
    pending.refresh_from_db()
    assert pending.status == ReservationStatus.NO_SHOW
    assert UserPenaltyStrike.objects.filter(user=buyer).count() == 1


@pytest.mark.parametrize(
    "case", ["unverified", "bad_request_id", "bad_sale_id", "no_items", "bad_quantity"]
)
def test_rejected_input_does_not_materialize(buyer, active_sale, brownie, overdue, case):
    """EMAIL_NOT_VERIFIED y la validación de entrada van antes de la materialización previa."""
    pending, _ = overdue(buyer), overdue(buyer)
    kwargs = {
        "sale_id": active_sale.id,
        "items": [{"sale_item_id": brownie.id, "quantity": 1}],
        "client_request_id": uuid.uuid4(),
    }
    expected = "VALIDATION_ERROR"
    if case == "unverified":
        buyer.email_verified_at = None
        buyer.save(update_fields=["email_verified_at"])
        expected = "EMAIL_NOT_VERIFIED"
    elif case == "bad_request_id":
        kwargs["client_request_id"] = "no-es-uuid"
    elif case == "bad_sale_id":
        kwargs["sale_id"] = "no-es-uuid"
    elif case == "no_items":
        kwargs["items"] = []
    else:
        kwargs["items"] = [{"sale_item_id": brownie.id, "quantity": 0}]

    with pytest.raises(DomainError) as exc:
        services.create_reservation(buyer, **kwargs)

    assert _error(exc).code == expected
    pending.refresh_from_db()
    assert pending.status == ReservationStatus.CONFIRMED
    assert not UserPenaltyStrike.objects.exists() and not UserSuspension.objects.exists()


def test_idempotent_replay_returns_original_even_after_suspension(
    buyer, active_sale, brownie, overdue
):
    request_id = uuid.uuid4()
    original, _ = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)
    overdue(buyer)
    overdue(buyer)

    replay, created = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)

    assert (replay.pk, created) == (original.pk, False)
    assert UserSuspension.objects.filter(user=buyer).count() == 1  # materializó igualmente


def test_max_active_reservations_per_buyer(
    buyer, active_sale, make_item, make_reservation, settings
):
    assert settings.MAX_ACTIVE_RESERVATIONS_PER_BUYER == 5
    items = [make_item(active_sale, name=f"P{i}") for i in range(7)]
    for item in items[:5]:
        make_reservation(active_sale, buyer, [(item, 1)])
    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(items[5], 1)])
    error = _error(exc)
    assert (error.code, error.status_code) == ("TOO_MANY_ACTIVE_RESERVATIONS", 409)
    assert error.details == {"limit": 5, "active": 5}
    assert _stock(items[5]) == 10


def test_cancelled_and_delivered_reservations_do_not_count_as_active(
    buyer, active_sale, make_item, make_reservation
):
    items = [make_item(active_sale, name=f"P{i}") for i in range(6)]
    now = timezone.now()
    for item in items[:4]:
        make_reservation(active_sale, buyer, [(item, 1)])
    make_reservation(
        active_sale,
        buyer,
        [(items[4], 1)],
        status=ReservationStatus.CANCELLED_BY_BUYER,
        cancelled_at=now,
    )
    make_reservation(
        active_sale, buyer, [(items[4], 1)], status=ReservationStatus.DELIVERED, delivered_at=now
    )
    reservation, created = reserve(buyer, active_sale, [(items[5], 1)])
    assert created  # 4 CONFIRMED + la nueva = 5


def test_seller_cannot_reserve_own_sale(seller_profile, active_sale, brownie):
    seller_user = seller_profile.user
    seller_user.email_verified_at = timezone.now()
    seller_user.save(update_fields=["email_verified_at"])
    with pytest.raises(DomainError) as exc:
        reserve(seller_user, active_sale, [(brownie, 1)])
    assert (_error(exc).code, _error(exc).status_code) == ("CANNOT_RESERVE_OWN_SALE", 403)
    assert _stock(brownie) == 10


# --- Guardias de venta y productos -----------------------------------------------------------


def _times(**hours):
    now = timezone.now()
    return {key: now + timedelta(hours=value) for key, value in hours.items()}


@pytest.mark.parametrize(
    ("status", "times"),
    [
        (SaleStatus.DRAFT, {"starts_at": 1, "ends_at": 3}),
        (SaleStatus.CANCELLED, {"starts_at": 1, "ends_at": 3}),
        (SaleStatus.PUBLISHED, {"starts_at": -3, "ends_at": -1}),  # RECONCILING
        (SaleStatus.PUBLISHED, {"starts_at": -6, "ends_at": -3}),  # CLOSED
    ],
    ids=["draft", "cancelled", "reconciling", "closed"],
)
def test_sale_must_be_published_upcoming_or_active(
    buyer, seller_profile, make_sale, make_item, status, times
):
    sale = make_sale(seller_profile, status=status, **_times(**times))
    item = make_item(sale)
    with pytest.raises(DomainError) as exc:
        reserve(buyer, sale, [(item, 1)])
    assert (_error(exc).code, _error(exc).status_code) == ("SALE_PHASE_INVALID", 409)
    assert _stock(item) == 10


def test_unknown_sale_is_not_found(buyer, brownie):
    with pytest.raises(DomainError) as exc:
        services.create_reservation(
            buyer,
            sale_id=uuid.uuid4(),
            items=[{"sale_item_id": brownie.id, "quantity": 1}],
            client_request_id=uuid.uuid4(),
        )
    assert (_error(exc).code, _error(exc).status_code) == ("NOT_FOUND", 404)


def test_inactive_or_foreign_items_are_not_found(
    buyer, seller_profile, active_sale, brownie, make_sale, make_item
):
    inactive = make_item(active_sale, name="Inactivo", is_active=False)
    foreign = make_item(make_sale(seller_profile, status=SaleStatus.PUBLISHED), name="Ajeno")
    for missing in (inactive, foreign):
        with pytest.raises(DomainError) as exc:
            reserve(buyer, active_sale, [(brownie, 1), (missing, 1)])
        error = _error(exc)
        assert (error.code, error.status_code) == ("NOT_FOUND", 404)
        assert error.details == {"sale_item_ids": [str(missing.id)]}
    assert _stock(brownie) == 10


def test_insufficient_stock_rolls_back_every_item(buyer, active_sale, brownie, make_item):
    scarce = make_item(active_sale, name="Escaso", initial_stock=2, available_stock=2)
    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(brownie, 1), (scarce, 3)])
    error = _error(exc)
    assert (error.code, error.status_code) == ("INSUFFICIENT_STOCK", 409)
    assert error.details == {"sale_item_id": str(scarce.id), "available_stock": 2, "requested": 3}
    assert (_stock(brownie), _stock(scarce)) == (10, 2)
    assert not Reservation.objects.exists()


def test_last_units_can_be_reserved(buyer, active_sale, make_item):
    item = make_item(active_sale, initial_stock=2, available_stock=2)
    reserve(buyer, active_sale, [(item, 2)])
    assert _stock(item) == 0


# --- max_per_buyer acumulado (blueprint §4.3) ------------------------------------------------


def test_max_per_buyer_applies_to_a_single_request(buyer, active_sale, make_item):
    item = make_item(active_sale, max_per_buyer=3)
    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(item, 4)])
    error = _error(exc)
    assert (error.code, error.status_code) == ("MAX_PER_BUYER_EXCEEDED", 409)
    assert error.details == {
        "sale_item_id": str(item.id),
        "max_per_buyer": 3,
        "already_reserved": 0,
        "requested": 4,
    }


@pytest.mark.parametrize(
    "status", [ReservationStatus.CONFIRMED, ReservationStatus.DELIVERED], ids=str.lower
)
def test_max_per_buyer_is_cumulative_over_confirmed_and_delivered(
    buyer, active_sale, make_item, make_reservation, status
):
    item = make_item(active_sale, max_per_buyer=3)
    extra = {"delivered_at": timezone.now()} if status == ReservationStatus.DELIVERED else {}
    make_reservation(active_sale, buyer, [(item, 2)], status=status, **extra)

    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(item, 2)])
    assert _error(exc).code == "MAX_PER_BUYER_EXCEEDED"
    assert _error(exc).details["already_reserved"] == 2

    _, created = reserve(buyer, active_sale, [(item, 1)])  # 2 + 1 = 3 <= 3
    assert created


def test_cancelled_units_do_not_count_for_max_per_buyer(
    buyer, active_sale, make_item, make_reservation
):
    item = make_item(active_sale, max_per_buyer=3)
    make_reservation(
        active_sale,
        buyer,
        [(item, 3)],
        status=ReservationStatus.CANCELLED_BY_BUYER,
        cancelled_at=timezone.now(),
    )
    _, created = reserve(buyer, active_sale, [(item, 3)])
    assert created


def test_max_per_buyer_is_per_buyer(buyer, other_buyer, active_sale, make_item, make_reservation):
    item = make_item(active_sale, max_per_buyer=2)
    make_reservation(active_sale, other_buyer, [(item, 2)])
    _, created = reserve(buyer, active_sale, [(item, 2)])
    assert created


# --- Validación de entrada -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("items", "field"),
    [
        ([], "items"),
        (None, "items"),
        ("brownie", "items"),
        (["no-es-dict"], "items"),
        ([{"sale_item_id": "no-uuid", "quantity": 1}], "items"),
        ([{"quantity": 1}], "items"),
        ([{"sale_item_id": "{id}", "quantity": 0}], "items"),
        ([{"sale_item_id": "{id}", "quantity": -1}], "items"),
        ([{"sale_item_id": "{id}", "quantity": "2"}], "items"),
        ([{"sale_item_id": "{id}", "quantity": 1.5}], "items"),
        ([{"sale_item_id": "{id}", "quantity": True}], "items"),
        (
            [{"sale_item_id": "{id}", "quantity": 1}, {"sale_item_id": "{id}", "quantity": 2}],
            "items",
        ),
    ],
)
def test_invalid_items_are_rejected(buyer, active_sale, brownie, items, field):
    if isinstance(items, list):
        items = [
            {k: (str(brownie.id) if v == "{id}" else v) for k, v in entry.items()}
            if isinstance(entry, dict)
            else entry
            for entry in items
        ]
    with pytest.raises(DomainError) as exc:
        services.create_reservation(
            buyer, sale_id=active_sale.id, items=items, client_request_id=uuid.uuid4()
        )
    error = _error(exc)
    assert (error.code, error.status_code) == ("VALIDATION_ERROR", 400)
    assert field in error.details
    assert _stock(brownie) == 10


@pytest.mark.parametrize("field", ["client_request_id", "sale_id"])
@pytest.mark.parametrize("value", [None, "", "abc", "x" * 65, 123])
def test_invalid_uuids_are_rejected(buyer, active_sale, brownie, field, value):
    kwargs = {
        "sale_id": active_sale.id,
        "client_request_id": uuid.uuid4(),
        "items": [{"sale_item_id": brownie.id, "quantity": 1}],
    }
    kwargs[field] = value
    with pytest.raises(DomainError) as exc:
        services.create_reservation(buyer, **kwargs)
    assert _error(exc).code == "VALIDATION_ERROR"
    assert field in _error(exc).details


def test_uuid_strings_are_accepted(buyer, active_sale, brownie):
    reservation, created = services.create_reservation(
        buyer,
        sale_id=str(active_sale.id),
        items=[{"sale_item_id": str(brownie.id), "quantity": 1}],
        client_request_id=str(uuid.uuid4()),
    )
    assert created and reservation.items.get().sale_item_id == brownie.id


# --- Idempotencia (client_request_id) --------------------------------------------------------


def test_same_request_returns_the_original_without_side_effects(
    buyer, active_sale, brownie, cookie, django_capture_on_commit_callbacks
):
    request_id = uuid.uuid4()
    with django_capture_on_commit_callbacks(execute=True):
        first, created_first = reserve(
            buyer, active_sale, [(brownie, 2), (cookie, 1)], request_id=request_id
        )
    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        # Mismo payload, otro orden de productos: sigue siendo el mismo pedido.
        second, created_second = reserve(
            buyer, active_sale, [(cookie, 1), (brownie, 2)], request_id=request_id
        )
    assert (created_first, created_second) == (True, False)
    assert second.pk == first.pk
    assert callbacks == [] and len(mail.outbox) == 1
    assert (_stock(brownie), _stock(cookie)) == (8, 9)
    assert Reservation.objects.count() == 1
    assert audit_actions_for(first.id) == ["RESERVATION_CREATED"]


@pytest.mark.parametrize("change", ["quantity", "items", "sale"])
def test_reused_request_id_with_a_different_payload_is_a_conflict(
    buyer, seller_profile, active_sale, brownie, cookie, make_sale, make_item, change
):
    request_id = uuid.uuid4()
    reserve(buyer, active_sale, [(brownie, 2)], request_id=request_id)

    if change == "quantity":
        sale, lines = active_sale, [(brownie, 3)]
    elif change == "items":
        sale, lines = active_sale, [(brownie, 2), (cookie, 1)]
    else:
        sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
        lines = [(make_item(sale), 2)]

    with pytest.raises(DomainError) as exc:
        reserve(buyer, sale, lines, request_id=request_id)
    assert (_error(exc).code, _error(exc).status_code) == ("IDEMPOTENCY_KEY_REUSED", 409)
    assert Reservation.objects.count() == 1 and _stock(brownie) == 8


def test_replay_returns_the_reservation_even_if_it_changed_state(buyer, active_sale, brownie):
    request_id = uuid.uuid4()
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)
    services.cancel_reservation_by_buyer(buyer, reservation.id)

    replay, created = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)
    assert created is False
    assert replay.pk == reservation.pk and replay.status == ReservationStatus.CANCELLED_BY_BUYER
    assert _stock(brownie) == 10  # la repetición no vuelve a descontar


def test_replay_is_answered_before_sale_phase_checks(buyer, active_sale, brownie):
    request_id = uuid.uuid4()
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)
    active_sale.status = SaleStatus.CANCELLED
    active_sale.save(update_fields=["status"])

    replay, created = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)
    assert (replay.pk, created) == (reservation.pk, False)


def test_same_request_id_is_independent_between_buyers(buyer, other_buyer, active_sale, brownie):
    request_id = uuid.uuid4()
    first, _ = reserve(buyer, active_sale, [(brownie, 1)], request_id=request_id)
    second, created = reserve(other_buyer, active_sale, [(brownie, 1)], request_id=request_id)
    assert created and first.pk != second.pk


# --- public_code -----------------------------------------------------------------------------


def test_generated_public_codes_use_the_unambiguous_alphabet():
    codes = {services.generate_public_code() for _ in range(300)}
    assert all(PUBLIC_CODE_RE.match(code) for code in codes)
    assert not set("".join(codes)) & set("01OIL")


def test_public_code_collision_is_retried_inside_a_savepoint(
    buyer, other_buyer, active_sale, brownie, make_reservation, monkeypatch
):
    make_reservation(active_sale, other_buyer, [(brownie, 1)], public_code="UT-AAAAAA")
    codes = iter(["UT-AAAAAA", "UT-AAAAAA", "UT-BBBBBB"])
    monkeypatch.setattr(services, "generate_public_code", lambda: next(codes))

    reservation, created = reserve(buyer, active_sale, [(brownie, 2)])

    assert created and reservation.public_code == "UT-BBBBBB"
    # La transacción externa siguió sana: líneas, stock y auditoría completos.
    assert ReservationItem.objects.filter(reservation=reservation).count() == 1
    assert _stock(brownie) == 7
    assert audit_actions_for(reservation.id) == ["RESERVATION_CREATED"]
    assert_stock_invariant(brownie)


def test_public_code_may_repeat_across_sales(
    buyer, seller_profile, active_sale, brownie, make_sale, make_item, make_reservation, monkeypatch
):
    other_sale = make_sale(seller_profile, status=SaleStatus.PUBLISHED)
    make_reservation(other_sale, buyer, [(make_item(other_sale), 1)], public_code="UT-AAAAAA")
    monkeypatch.setattr(services, "generate_public_code", lambda: "UT-AAAAAA")
    reservation, _ = reserve(buyer, active_sale, [(brownie, 1)])
    assert reservation.public_code == "UT-AAAAAA"


def test_exhausted_public_code_attempts_roll_back_everything(
    buyer, other_buyer, active_sale, brownie, make_reservation, monkeypatch
):
    make_reservation(active_sale, other_buyer, [(brownie, 1)], public_code="UT-AAAAAA")
    attempts = []

    def always_colliding():
        attempts.append(1)
        return "UT-AAAAAA"

    monkeypatch.setattr(services, "generate_public_code", always_colliding)
    with pytest.raises(DomainError) as exc:
        reserve(buyer, active_sale, [(brownie, 2)])
    assert (_error(exc).code, _error(exc).status_code) == ("PUBLIC_CODE_GENERATION_FAILED", 503)
    assert len(attempts) == services.PUBLIC_CODE_MAX_ATTEMPTS
    assert Reservation.objects.filter(buyer=buyer).count() == 0
    assert _stock(brownie) == 9  # solo la reserva previa de other_buyer
