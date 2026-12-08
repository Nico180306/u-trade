"""Concurrencia real del motor de penalizaciones (TransactionTestCase + hilos, Regla 7).

Mismo patrón que apps/reservations/tests/test_concurrency.py: Barrier para arrancar a la vez,
Event + espera de una condición en pg_stat_activity para los intercalados deterministas (nunca
sleep), connection.close() en el finally de cada hilo y join con timeout. Un deadlock aparece
como OperationalError (40P01) en el resultado del hilo y hace fallar la prueba.

a) Dos crons simultáneos: 1 strike por reserva y una sola suspensión por comprador.
d) Aprobación de disputa (void_strike) vs cron sobre el mismo comprador: el lock FOR UPDATE del
   User en void_strike hace que la re-evaluación vea el strike nuevo del cron y conserve la
   ventana de la suspensión levantada.
e) KEY SHARE del admin: un admin que además es vendedor edita su venta (sales.update_sale audita
   DESPUÉS de bloquear la venta) mientras un comprador reserva en ella y el admin anula un strike
   de ese comprador. Con FOR UPDATE sobre el admin, los tres forman un ciclo.
"""

import threading
import time
import uuid
from contextlib import contextmanager
from decimal import Decimal
from unittest import mock

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from apps.penalties import services
from apps.penalties.models import UserPenaltyStrike, UserSuspension
from apps.penalties.tests.conftest import closed_sale_times
from apps.reservations.models import Reservation, ReservationItem, ReservationStatus
from apps.reservations.services import generate_public_code
from apps.reservations.tests.conftest import _make_buyer, _make_seller, active_sale_times, reserve
from apps.reservations.tests.test_concurrency import (
    THREAD_TIMEOUT,
    join_all,
    run_concurrently,
    start_worker,
)
from apps.sales import services as sales_services
from apps.sales.models import SaleItem, ScheduledSale
from apps.sellers.models import SellerProfile

# --- Helpers ---------------------------------------------------------------------------------


def wait_until(predicate, *, timeout: float = 10, what: str = "condición") -> None:
    """Sondeo acotado de una condición (no fija el orden con sleep)."""
    deadline = time.monotonic() + timeout
    pause = threading.Event()
    while not predicate():
        assert time.monotonic() < deadline, f"No se cumplió: {what}"
        pause.wait(0.02)


def lock_waiters() -> int:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity "
            "WHERE datname = current_database() AND pid <> pg_backend_pid() "
            "AND wait_event_type = 'Lock'"
        )
        return cursor.fetchone()[0]


@contextmanager
def pause_cron_before_evaluation():
    """Pausa la primera evaluación de suspensiones del camino de materialización (la que no
    hereda ventana), con los strikes nuevos ya insertados y sus locks tomados."""
    reached, release = threading.Event(), threading.Event()
    real = services._evaluate_suspensions
    paused_once = threading.Lock()

    def paused(user, now, **kwargs):
        if kwargs.get("inherit_window") is None and paused_once.acquire(blocking=False):
            reached.set()
            assert release.wait(THREAD_TIMEOUT), "El test nunca liberó la pausa"
        return real(user, now, **kwargs)

    with mock.patch.object(services, "_evaluate_suspensions", paused):
        try:
            yield reached, release
        finally:
            release.set()


class PenaltyFixturesMixin:
    def setUp(self):
        self.seller = _make_seller("vendedor-pen@example.com", "Penalizaciones")
        self.buyer = _make_buyer("comprador-pen@example.com")
        self.admin = _make_buyer("admin-pen@example.com")
        self.admin.is_staff = True
        self.admin.save(update_fields=["is_staff"])

    def overdue(self, buyer, seller=None) -> Reservation:
        """Reserva CONFIRMED en una venta CLOSED (venta propia por reserva)."""
        sale = ScheduledSale.objects.create(
            seller=seller or self.seller,
            title="Venta cerrada",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **closed_sale_times(),
        )
        item = SaleItem.objects.create(
            sale=sale, name="Brownie", unit_price="1.50", initial_stock=10, available_stock=9
        )
        reservation = Reservation.objects.create(
            sale=sale,
            buyer=buyer,
            client_request_id=uuid.uuid4(),
            public_code=generate_public_code(),
            total_amount_snapshot=Decimal("1.50"),
        )
        ReservationItem.objects.create(
            reservation=reservation,
            sale_item=item,
            item_name_snapshot=item.name,
            unit_price_snapshot=item.unit_price,
            quantity=1,
        )
        return reservation

    def suspended_with_pending_third(self):
        """A y B consumidos por S1, disputa OPEN sobre A y una tercera reserva vencida aún sin
        materializar (se crea después de la disputa, que materializa al comprador)."""
        self.overdue(self.buyer)
        self.overdue(self.buyer)
        services.materialize_no_shows(user_id=self.buyer.pk)
        a, b = UserPenaltyStrike.objects.filter(user=self.buyer).order_by("created_at", "id")
        s1 = UserSuspension.objects.get(user=self.buyer)
        dispute = services.create_noshow_dispute(self.buyer, a.pk, reason="Sí retiré.")
        pending = self.overdue(self.buyer)
        return a, b, s1, dispute, pending


def assert_ok(*results) -> None:
    for result in results:
        assert result, "El hilo no dejó resultado"
        assert result[0][0] == "ok", result[0]


# --- a) Dos crons simultáneos ----------------------------------------------------------------


class ConcurrentCronTests(PenaltyFixturesMixin, TransactionTestCase):
    def test_two_simultaneous_crons_create_one_strike_per_reservation(self):
        other = _make_buyer("otro-pen@example.com")
        mine = [self.overdue(self.buyer) for _ in range(3)]
        theirs = [self.overdue(other) for _ in range(2)]

        results = run_concurrently(services.materialize_no_shows, services.materialize_no_shows)

        totals = {key: sum(value[key] for _, value in results) for key in results[0][1]}
        self.assertEqual(
            totals, {"materialized": 5, "strikes_created": 5, "suspensions_created": 2, "failed": 0}
        )
        for reservation in mine + theirs:
            reservation.refresh_from_db()
            self.assertEqual(reservation.status, ReservationStatus.NO_SHOW)
            self.assertEqual(UserPenaltyStrike.objects.filter(reservation=reservation).count(), 1)
        self.assertEqual(UserSuspension.objects.filter(user=self.buyer).count(), 1)
        self.assertEqual(UserSuspension.objects.filter(user=other).count(), 1)
        self.assertEqual(
            UserPenaltyStrike.objects.filter(user=self.buyer, consumed_at__isnull=True).count(), 1
        )

    def test_concurrent_evaluations_do_not_duplicate_suspensions(self):
        """Dos materializaciones lazy del mismo comprador con 2 strikes sin consumir: el lock
        del User serializa la evaluación (sin él, ambas leen los mismos 2 strikes)."""
        for _ in range(2):
            reservation = self.overdue(self.buyer)
            Reservation.objects.filter(pk=reservation.pk).update(status=ReservationStatus.NO_SHOW)
            UserPenaltyStrike.objects.create(user=self.buyer, reservation=reservation)

        reached, release = threading.Event(), threading.Event()
        real_create = services._create_suspension
        first = threading.Lock()

        def paused_create(user, **kwargs):
            if first.acquire(blocking=False):
                reached.set()
                assert release.wait(THREAD_TIMEOUT)
            return real_create(user, **kwargs)

        with mock.patch.object(services, "_create_suspension", paused_create):
            t1, r1 = start_worker(lambda: services.materialize_no_shows(user_id=self.buyer.pk))
            assert reached.wait(THREAD_TIMEOUT)
            t2, r2 = start_worker(lambda: services.materialize_no_shows(user_id=self.buyer.pk))
            wait_until(lambda: lock_waiters() >= 1 or not t2.is_alive(), what="T2 bloqueado")
            release.set()
            join_all(t1, t2)

        assert_ok(r1, r2)
        self.assertEqual(UserSuspension.objects.filter(user=self.buyer).count(), 1)
        self.assertEqual(r1[0][1]["suspensions_created"] + r2[0][1]["suspensions_created"], 1)


# --- d) Aprobación de disputa vs cron --------------------------------------------------------


class DisputeApprovalVsCronTests(PenaltyFixturesMixin, TransactionTestCase):
    def _approve(self, dispute):
        return lambda: services.resolve_noshow_dispute(
            dispute.pk, admin_user=self.admin, decision="APPROVED", resolution_note="Verificado."
        )

    def _assert_single_active_suspension_with(self, a, b, c):
        a.refresh_from_db()
        b.refresh_from_db()
        c.refresh_from_db()
        self.assertIsNotNone(a.voided_at)
        live = UserSuspension.objects.filter(user=self.buyer, lifted_at__isnull=True)
        self.assertEqual(live.count(), 1)
        suspension = live.get()
        self.assertEqual({b.suspension_id, c.suspension_id}, {suspension.id})
        return suspension

    def test_cron_first_then_approval_keeps_original_window(self):
        """El cron inserta C y se pausa antes de evaluar; la aprobación espera el lock del User
        y, al entrar, ve C: S2 hereda la ventana de S1 consumiendo B y C."""
        a, b, s1, dispute, pending = self.suspended_with_pending_third()
        approve = self._approve(dispute)

        with pause_cron_before_evaluation() as (reached, release):
            cron_thread, cron = start_worker(services.materialize_no_shows)
            assert reached.wait(THREAD_TIMEOUT), "el cron no llegó a evaluar"
            approve_thread, approval = start_worker(approve)
            wait_until(
                lambda: lock_waiters() >= 1 or not approve_thread.is_alive(),
                what="la aprobación espera el lock del comprador",
            )
            release.set()
            join_all(cron_thread, approve_thread)

        assert_ok(cron, approval)
        c = UserPenaltyStrike.objects.get(reservation=pending)
        s2 = self._assert_single_active_suspension_with(a, b, c)
        s1.refresh_from_db()
        self.assertIsNotNone(s1.lifted_at)
        self.assertEqual((s2.starts_at, s2.ends_at), (s1.starts_at, s1.ends_at))

    def test_approval_and_cron_with_barrier_keep_invariants(self):
        a, b, s1, dispute, pending = self.suspended_with_pending_third()
        approve = self._approve(dispute)

        run_concurrently(services.materialize_no_shows, approve)

        c = UserPenaltyStrike.objects.get(reservation=pending)
        suspension = self._assert_single_active_suspension_with(a, b, c)
        self.assertLessEqual(suspension.starts_at, timezone.now())
        s1.refresh_from_db()
        self.assertIsNotNone(s1.lifted_at)


# --- e) KEY SHARE del admin ------------------------------------------------------------------


class AdminKeyShareTests(TransactionTestCase):
    def test_void_while_admin_seller_edits_sale_and_buyer_reserves_does_not_deadlock(self):
        first = _make_buyer("u1-pen@example.com")
        second = _make_buyer("u2-pen@example.com")
        # El admin debe tener el id menor: void_strike lo bloquea antes que al comprador.
        admin, buyer = sorted([first, second], key=lambda user: user.pk)
        admin.is_staff = True
        admin.save(update_fields=["is_staff"])
        admin_profile = SellerProfile.objects.create(
            user=admin, venture_name="Admin vendedor", description="x", contact_phone="0991234567"
        )
        sale = ScheduledSale.objects.create(
            seller=admin_profile,
            title="Venta del admin",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **active_sale_times(),
        )
        item = SaleItem.objects.create(
            sale=sale, name="Brownie", unit_price="1.50", initial_stock=10, available_stock=10
        )
        other_seller = _make_seller("otro-vendedor-pen@example.com", "Otro")
        strike = self._strike_for(buyer, other_seller)

        reached, release = threading.Event(), threading.Event()
        real_audit = sales_services.record_audit

        def paused_audit(**kwargs):
            if kwargs["action"] == "SALE_UPDATED":
                reached.set()
                assert release.wait(THREAD_TIMEOUT)
            return real_audit(**kwargs)

        with mock.patch.object(sales_services, "record_audit", paused_audit):
            edit_thread, edit = start_worker(
                lambda: sales_services.update_sale(admin_profile, sale.id, title="Nuevo título")
            )
            assert reached.wait(THREAD_TIMEOUT), "update_sale no llegó a auditar"
            reserve_thread, reservation = start_worker(lambda: reserve(buyer, sale, [(item, 1)]))
            wait_until(lambda: lock_waiters() >= 1, what="la reserva espera la venta")
            void_thread, void = start_worker(
                lambda: services.void_strike(strike.pk, admin_user=admin, void_reason="Error.")
            )
            wait_until(lambda: lock_waiters() >= 2, what="void espera al comprador")
            release.set()
            join_all(edit_thread, reserve_thread, void_thread)

        assert_ok(edit, reservation, void)
        strike.refresh_from_db()
        self.assertIsNotNone(strike.voided_at)
        self.assertEqual(Reservation.objects.filter(sale=sale).count(), 1)

    @staticmethod
    def _strike_for(buyer, seller) -> UserPenaltyStrike:
        sale = ScheduledSale.objects.create(
            seller=seller,
            title="Venta cerrada",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **closed_sale_times(),
        )
        item = SaleItem.objects.create(
            sale=sale, name="Brownie", unit_price="1.50", initial_stock=10, available_stock=9
        )
        reservation = Reservation.objects.create(
            sale=sale,
            buyer=buyer,
            client_request_id=uuid.uuid4(),
            public_code=generate_public_code(),
            total_amount_snapshot=Decimal("1.50"),
            status=ReservationStatus.NO_SHOW,
        )
        ReservationItem.objects.create(
            reservation=reservation,
            sale_item=item,
            item_name_snapshot=item.name,
            unit_price_snapshot=item.unit_price,
            quantity=1,
        )
        return UserPenaltyStrike.objects.create(user=buyer, reservation=reservation)


# --- Locks tomados por la materialización ----------------------------------------------------


class MaterializeLockScopeTests(PenaltyFixturesMixin, TransactionTestCase):
    def _relation_modes(self) -> dict[str, set[str]]:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT c.relname, l.mode FROM pg_locks l JOIN pg_class c ON c.oid = l.relation "
                "WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation'"
            )
            modes: dict[str, set[str]] = {}
            for relname, mode in cursor.fetchall():
                modes.setdefault(relname, set()).add(mode)
            return modes

    def _try_lock_from_other_connection(self, table: str, pk) -> str:
        """FOR UPDATE NOWAIT desde otra conexión: "free" si se obtuvo, "locked" si no."""

        def attempt():
            from django.db import OperationalError, transaction

            try:
                with transaction.atomic(), connection.cursor() as cursor:
                    cursor.execute(f"SELECT 1 FROM {table} WHERE id = %s FOR UPDATE NOWAIT", [pk])
                return "free"
            except OperationalError:
                return "locked"

        thread, result = start_worker(attempt)
        join_all(thread)
        return result[0][1]

    def test_materialize_locks_reservation_rows_but_not_sale_or_seller(self):
        """FOR UPDATE OF self: la reserva queda bloqueada; ScheduledSale y SellerProfile no
        (ni lock de fila ni RowShareLock de tabla), aunque la consulta los une con select_related.
        """
        from django.db import transaction

        reservation = self.overdue(self.buyer)
        sale = reservation.sale

        with transaction.atomic():
            locked = services._lock_buyer(self.buyer.pk)
            summary = services.materialize_for_locked_user(locked, timezone.now(), notify=False)
            self.assertEqual(summary["materialized"], 1)

            modes = self._relation_modes()
            self.assertIn("RowShareLock", modes.get("reservations_reservation", set()))
            self.assertNotIn("RowShareLock", modes.get("sales_scheduledsale", set()))
            self.assertNotIn("RowShareLock", modes.get("sellers_sellerprofile", set()))

            self.assertEqual(
                self._try_lock_from_other_connection("sales_scheduledsale", sale.pk), "free"
            )
            self.assertEqual(
                self._try_lock_from_other_connection("sellers_sellerprofile", self.seller.pk),
                "free",
            )
            self.assertEqual(
                self._try_lock_from_other_connection("reservations_reservation", reservation.pk),
                "locked",
            )


# --- b/c) Cron vs create_reservation ---------------------------------------------------------


class CronVsReservationMixin(PenaltyFixturesMixin):
    def setUp(self):
        super().setUp()
        self.live_sale = ScheduledSale.objects.create(
            seller=self.seller,
            title="Venta activa",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **active_sale_times(),
        )
        self.live_item = SaleItem.objects.create(
            sale=self.live_sale,
            name="Brownie",
            unit_price="1.50",
            initial_stock=20,
            available_stock=20,
        )

    def reserve_fn(self, buyer):
        return lambda: reserve(buyer, self.live_sale, [(self.live_item, 1)])

    def assert_one_strike_per_reservation(self, reservations):
        for reservation in reservations:
            reservation.refresh_from_db()
            self.assertEqual(reservation.status, ReservationStatus.NO_SHOW)
            self.assertEqual(UserPenaltyStrike.objects.filter(reservation=reservation).count(), 1)


class CronVsReservationSameBuyerTests(CronVsReservationMixin, TransactionTestCase):
    """b) Cron y create_reservation del mismo comprador con 2 reservas vencidas."""

    def test_reservation_waits_for_cron_and_sees_the_suspension(self):
        pending = [self.overdue(self.buyer), self.overdue(self.buyer)]

        with pause_cron_before_evaluation() as (reached, release):
            cron_thread, cron = start_worker(services.materialize_no_shows)
            assert reached.wait(THREAD_TIMEOUT), "el cron no llegó a evaluar"
            reserve_thread, reservation = start_worker(self.reserve_fn(self.buyer))
            wait_until(lambda: lock_waiters() >= 1, what="la reserva espera el lock del User")
            release.set()
            join_all(cron_thread, reserve_thread)

        assert_ok(cron)
        self.assertEqual(reservation[0], ("domain", "USER_SUSPENDED"))
        self.assertEqual(cron[0][1]["suspensions_created"], 1)
        self.assert_one_strike_per_reservation(pending)
        self.assertEqual(UserSuspension.objects.filter(user=self.buyer).count(), 1)
        self.assertFalse(Reservation.objects.filter(sale=self.live_sale).exists())

    def test_barrier_cron_and_reservation_always_end_suspended(self):
        pending = [self.overdue(self.buyer), self.overdue(self.buyer)]

        cron, reservation = run_concurrently(
            services.materialize_no_shows, self.reserve_fn(self.buyer)
        )

        self.assertEqual(cron[0], "ok")
        self.assertEqual(reservation, ("domain", "USER_SUSPENDED"))
        self.assert_one_strike_per_reservation(pending)
        self.assertEqual(UserSuspension.objects.filter(user=self.buyer).count(), 1)
        self.assertEqual(UserPenaltyStrike.objects.filter(user=self.buyer).count(), 2)

    def test_barrier_single_pending_no_show_lets_the_reservation_through(self):
        pending = self.overdue(self.buyer)

        cron, reservation = run_concurrently(
            services.materialize_no_shows, self.reserve_fn(self.buyer)
        )

        self.assertEqual((cron[0], reservation[0]), ("ok", "ok"))
        self.assert_one_strike_per_reservation([pending])
        self.assertFalse(UserSuspension.objects.exists())


class CronManyBuyersVsReservationTests(CronVsReservationMixin, TransactionTestCase):
    """c) Cron global con varios compradores vs create_reservation de uno de ellos."""

    def test_barrier_cron_with_many_buyers_and_two_reservations(self):
        others = [_make_buyer(f"pen-{n}@example.com") for n in range(3)]
        target_pending = [self.overdue(self.buyer), self.overdue(self.buyer)]
        others_pending = [self.overdue(user) for user in others]

        cron, target, other = run_concurrently(
            services.materialize_no_shows,
            self.reserve_fn(self.buyer),
            self.reserve_fn(others[0]),
        )

        self.assertEqual(cron[0], "ok")
        self.assertEqual(target, ("domain", "USER_SUSPENDED"))
        self.assertEqual(other[0], "ok")
        self.assert_one_strike_per_reservation(target_pending + others_pending)
        self.assertEqual(
            list(UserSuspension.objects.values_list("user_id", flat=True)), [self.buyer.pk]
        )
        self.assertEqual(Reservation.objects.filter(sale=self.live_sale).count(), 1)

    def test_cron_holds_only_the_current_buyer_lock(self):
        """Una transacción corta por comprador: con el cron pausado en el último comprador
        (id mayor), el primero (id menor, ya procesado) reserva sin esperar."""
        users = sorted(
            [self.buyer, *[_make_buyer(f"pen-{n}@example.com") for n in range(3)]],
            key=lambda user: user.pk,
        )
        first, last = users[0], users[-1]
        for user in users:
            self.overdue(user)

        reached, release = threading.Event(), threading.Event()
        real = services._evaluate_suspensions

        def pause_on_last(user, now, **kwargs):
            if user.pk == last.pk:
                reached.set()
                assert release.wait(THREAD_TIMEOUT)
            return real(user, now, **kwargs)

        with mock.patch.object(services, "_evaluate_suspensions", pause_on_last):
            cron_thread, cron = start_worker(services.materialize_no_shows)
            try:
                assert reached.wait(THREAD_TIMEOUT), "el cron no llegó al último comprador"
                reserve_thread, reservation = start_worker(self.reserve_fn(first))
                reserve_thread.join(timeout=10)
                self.assertFalse(reserve_thread.is_alive(), "la reserva esperó al cron")
            finally:
                release.set()
                join_all(cron_thread)
            join_all(reserve_thread)

        assert_ok(cron, reservation)
        self.assertEqual(cron[0][1]["materialized"], len(users))
