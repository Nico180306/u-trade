"""Concurrencia real sobre PostgreSQL 16 (TransactionTestCase + hilos, Regla 7).

Cada prueba arranca sus hilos a la vez con threading.Barrier, cierra la conexión de cada hilo
en un finally y espera con join(timeout). Ninguna depende de time.sleep() para el orden: las
aserciones valen para cualquier intercalado (los tests deterministas de abajo esperan una
condición en pg_stat_activity, no un tiempo fijo). Un deadlock de PostgreSQL aparecería como
OperationalError en el resultado del hilo y haría fallar la prueba.

Incluye la carrera create_reservation vs sales.cancel_sale (CancelSaleRaceTests) en sus dos
órdenes deterministas y en una variante repetida con Barrier.
"""

import threading
import time
import uuid
from collections import Counter
from contextlib import contextmanager
from datetime import timedelta
from unittest import mock

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from apps.core.exceptions import DomainError
from apps.reservations import services
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.tests.conftest import (
    _make_buyer,
    _make_seller,
    active_sale_times,
    assert_stock_invariant,
    backdate,
    reserve,
)
from apps.sales import services as sales_services
from apps.sales.models import SaleItem, SaleStatus, ScheduledSale
from apps.sellers.models import SellerProfile

THREAD_TIMEOUT = 30


def run_concurrently(*callables) -> list[tuple[str, object]]:
    """Ejecuta cada callable en su hilo, todos liberados a la vez por una Barrier.

    Devuelve por hilo ("ok", valor), ("domain", code) o ("exception", repr) y falla si algún
    hilo no termina dentro del timeout.
    """
    barrier = threading.Barrier(len(callables))
    results: list[tuple[str, object] | None] = [None] * len(callables)

    def worker(index, fn):
        try:
            barrier.wait(timeout=THREAD_TIMEOUT)
            results[index] = ("ok", fn())
        except DomainError as exc:
            results[index] = ("domain", exc.code)
        except Exception as exc:  # deadlock u otro error inesperado
            results[index] = ("exception", repr(exc))
        finally:
            connection.close()

    threads = [
        threading.Thread(target=worker, args=(i, fn), daemon=True) for i, fn in enumerate(callables)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=THREAD_TIMEOUT)
    assert not any(thread.is_alive() for thread in threads), "Un hilo no terminó (¿bloqueo?)"
    assert all(result is not None for result in results)
    unexpected = [result for result in results if result[0] == "exception"]
    assert not unexpected, unexpected
    return results


def outcome_counts(results) -> Counter:
    return Counter("ok" if kind == "ok" else value for kind, value in results)


class ReservationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.seller = _make_seller("vendedora@example.com", "Brownies Concurrentes")
        self.sale = ScheduledSale.objects.create(
            seller=self.seller,
            title="Venta concurrente",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **active_sale_times(),
        )
        self.buyer_a = _make_buyer("a@example.com")
        self.buyer_b = _make_buyer("b@example.com")

    def _item(self, name="Brownie", stock=10, max_per_buyer=5) -> SaleItem:
        return SaleItem.objects.create(
            sale=self.sale,
            name=name,
            unit_price="1.50",
            initial_stock=stock,
            available_stock=stock,
            max_per_buyer=max_per_buyer,
        )

    def _available(self, item) -> int:
        return SaleItem.objects.values_list("available_stock", flat=True).get(pk=item.pk)

    # a) La última unidad --------------------------------------------------------------------

    def test_two_buyers_racing_for_the_last_unit_only_one_wins(self):
        item = self._item(stock=1)
        results = run_concurrently(
            lambda: reserve(self.buyer_a, self.sale, [(item, 1)]),
            lambda: reserve(self.buyer_b, self.sale, [(item, 1)]),
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 1, "INSUFFICIENT_STOCK": 1}))
        self.assertEqual(self._available(item), 0)
        self.assertEqual(Reservation.objects.count(), 1)
        assert_stock_invariant(item)

    # b) Orden inverso de productos sin deadlock --------------------------------------------

    def test_opposite_item_order_does_not_deadlock(self):
        first = self._item("A", stock=10)
        second = self._item("B", stock=10)
        results = run_concurrently(
            lambda: reserve(self.buyer_a, self.sale, [(first, 2), (second, 3)]),
            lambda: reserve(self.buyer_b, self.sale, [(second, 1), (first, 4)]),
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 2}))
        self.assertEqual((self._available(first), self._available(second)), (4, 6))
        assert_stock_invariant(first, second)

    def test_opposite_item_order_with_scarce_stock_keeps_exact_stock(self):
        first = self._item("A", stock=3)
        second = self._item("B", stock=3)
        results = run_concurrently(
            lambda: reserve(self.buyer_a, self.sale, [(first, 2), (second, 2)]),
            lambda: reserve(self.buyer_b, self.sale, [(second, 2), (first, 2)]),
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 1, "INSUFFICIENT_STOCK": 1}))
        self.assertEqual((self._available(first), self._available(second)), (1, 1))
        assert_stock_invariant(first, second)

    # c) Mismo client_request_id en paralelo -------------------------------------------------

    def test_concurrent_retries_with_same_request_id_create_one_reservation(self):
        item = self._item(stock=10)
        request_id = uuid.uuid4()
        results = run_concurrently(
            *[
                (lambda: reserve(self.buyer_a, self.sale, [(item, 2)], request_id=request_id))
                for _ in range(3)
            ]
        )
        self.assertTrue(all(kind == "ok" for kind, _ in results), results)
        created_flags = sorted(value[1] for _, value in results)
        self.assertEqual(created_flags, [False, False, True])
        self.assertEqual(len({value[0].pk for _, value in results}), 1)
        self.assertEqual(Reservation.objects.count(), 1)
        self.assertEqual(self._available(item), 8)

    # d) Tope de 5 reservas activas ----------------------------------------------------------

    def test_active_reservation_limit_holds_under_concurrency(self):
        items = [self._item(f"P{i}") for i in range(6)]
        for item in items[:4]:
            reserve(self.buyer_a, self.sale, [(item, 1)])
        results = run_concurrently(
            lambda: reserve(self.buyer_a, self.sale, [(items[4], 1)]),
            lambda: reserve(self.buyer_a, self.sale, [(items[5], 1)]),
        )
        self.assertEqual(
            outcome_counts(results), Counter({"ok": 1, "TOO_MANY_ACTIVE_RESERVATIONS": 1})
        )
        self.assertEqual(
            Reservation.objects.filter(
                buyer=self.buyer_a, status=ReservationStatus.CONFIRMED
            ).count(),
            5,
        )
        assert_stock_invariant(*items)

    # max_per_buyer acumulado ----------------------------------------------------------------

    def test_cumulative_max_per_buyer_holds_under_concurrency(self):
        item = self._item(stock=10, max_per_buyer=3)
        results = run_concurrently(
            lambda: reserve(self.buyer_a, self.sale, [(item, 2)]),
            lambda: reserve(self.buyer_a, self.sale, [(item, 2)]),
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 1, "MAX_PER_BUYER_EXCEEDED": 1}))
        self.assertEqual(self._available(item), 8)

    # e) Cancelación del comprador vs liberación del vendedor -------------------------------

    def test_buyer_cancel_and_seller_release_race_applies_one_transition(self):
        item = self._item(stock=10)
        reservation, _ = reserve(self.buyer_a, self.sale, [(item, 3)])
        backdate(reservation, minutes=31)

        results = run_concurrently(
            lambda: services.cancel_reservation_by_buyer(self.buyer_a, reservation.id),
            lambda: services.release_reservation_by_seller(
                self.seller, reservation.id, reason="No llegó"
            ),
        )
        self.assertEqual(
            outcome_counts(results), Counter({"ok": 1, "RESERVATION_NOT_CONFIRMED": 1})
        )
        reservation.refresh_from_db()
        self.assertIn(
            reservation.status,
            {ReservationStatus.CANCELLED_BY_BUYER, ReservationStatus.CANCELLED_BY_SELLER},
        )
        self.assertEqual(self._available(item), 10)  # restaurado una sola vez
        released = reservation.status == ReservationStatus.CANCELLED_BY_SELLER
        self.assertEqual(
            SellerProfile.objects.get(pk=self.seller.pk).releases_count, 1 if released else 0
        )
        assert_stock_invariant(item)

    # Reservas y cancelaciones mezcladas -----------------------------------------------------

    def test_mixed_reserve_and_cancel_keep_the_stock_invariant(self):
        item = self._item(stock=6)
        existing, _ = reserve(self.buyer_a, self.sale, [(item, 2)])
        buyer_c = _make_buyer("c@example.com")
        results = run_concurrently(
            lambda: services.cancel_reservation_by_buyer(self.buyer_a, existing.id),
            lambda: reserve(self.buyer_b, self.sale, [(item, 3)]),
            lambda: reserve(buyer_c, self.sale, [(item, 3)]),
        )
        counts = outcome_counts(results)
        # El cancel siempre pasa; de las 2 reservas de 3 pasan las dos si el cancel llegó
        # antes que alguna, o solo una si ambas llegaron antes del cancel.
        self.assertGreaterEqual(counts["ok"], 2)
        assert_stock_invariant(item)
        self.assertGreaterEqual(self._available(item), 0)
        self.assertLessEqual(self._available(item), 6)


# --- Intercalados deterministas (Event + espera en pg_stat_activity) -------------------------
#
# Fuerzan el peor orden posible para los locks implícitos de FK: un INSERT con FK (p. ej.
# AuditLog.actor -> User) toma FOR KEY SHARE sobre la fila referenciada, y eso conflictúa con
# FOR UPDATE. Patrón:
#   1) T1 corre hasta justo antes de su record_audit (hook con mock.patch) y se pausa con sus
#      locks tomados;
#   2) se lanza T2 y se espera a verlo bloqueado por un lock en pg_stat_activity (sondeo acotado
#      de una condición; no fija el orden con sleep);
#   3) se libera T1. Con un orden de locks incorrecto, PostgreSQL detecta el ciclo (40P01) y
#      aborta a uno; con la jerarquía correcta ambos terminan.


def start_worker(fn) -> tuple[threading.Thread, list]:
    result: list = []

    def worker():
        try:
            result.append(("ok", fn()))
        except DomainError as exc:
            result.append(("domain", exc.code))
        except Exception as exc:  # deadlock (OperationalError 40P01) u otro inesperado
            result.append(("exception", repr(exc)))
        finally:
            connection.close()

    thread = threading.Thread(target=worker, daemon=True)
    thread.start()
    return thread, result


def join_all(*threads) -> None:
    for thread in threads:
        thread.join(timeout=THREAD_TIMEOUT)
    assert not any(thread.is_alive() for thread in threads), "Un hilo no terminó (¿bloqueo?)"


def wait_for_lock_waiter(timeout: float = 10) -> None:
    """Espera hasta ver otra sesión de esta base esperando un lock (wait_event_type='Lock')."""
    deadline = time.monotonic() + timeout
    pause = threading.Event()
    with connection.cursor() as cursor:
        while True:
            cursor.execute(
                "SELECT count(*) FROM pg_stat_activity "
                "WHERE datname = current_database() AND pid <> pg_backend_pid() "
                "AND wait_event_type = 'Lock'"
            )
            if cursor.fetchone()[0] >= 1:
                return
            assert time.monotonic() < deadline, "Ninguna sesión llegó a esperar un lock"
            pause.wait(0.02)


@contextmanager
def pause_before_audit(module, action: str):
    """Pausa el record_audit de `action` en `module` hasta que el test lo libere."""
    reached, release = threading.Event(), threading.Event()
    real = module.record_audit
    target_action = action

    def paused(**kwargs):
        if kwargs["action"] == target_action:
            reached.set()
            assert release.wait(THREAD_TIMEOUT), "El test nunca liberó la pausa"
        return real(**kwargs)

    with mock.patch.object(module, "record_audit", paused):
        try:
            yield reached, release
        finally:
            release.set()


def assert_no_exception(*results) -> None:
    for result in results:
        assert result, "El hilo no dejó resultado"
        assert result[0][0] != "exception", result[0][1]


class ImplicitForeignKeyLockTests(TransactionTestCase):
    def setUp(self):
        self.seller = _make_seller("fk@example.com", "Locks Implícitos")
        self.sale = ScheduledSale.objects.create(
            seller=self.seller,
            title="Venta activa",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **active_sale_times(),
        )
        self.item = SaleItem.objects.create(
            sale=self.sale, name="Brownie", unit_price="1.50", initial_stock=10, available_stock=10
        )
        self.buyer = _make_buyer("comprador-fk@example.com")

    def _available(self) -> int:
        return SaleItem.objects.values_list("available_stock", flat=True).get(pk=self.item.pk)

    # g) El mismo comprador cancela una reserva y crea otra en la misma venta ----------------

    def test_buyer_cancel_and_create_in_parallel_do_not_deadlock(self):
        existing, _ = reserve(self.buyer, self.sale, [(self.item, 2)])

        with pause_before_audit(services, "RESERVATION_CANCELLED_BY_BUYER") as (reached, go):
            cancel_thread, cancel = start_worker(
                lambda: services.cancel_reservation_by_buyer(self.buyer, existing.id)
            )
            assert reached.wait(THREAD_TIMEOUT), "cancel no llegó a auditar"
            create_thread, create = start_worker(
                lambda: reserve(self.buyer, self.sale, [(self.item, 3)])
            )
            wait_for_lock_waiter()
            go.set()
            join_all(cancel_thread, create_thread)

        assert_no_exception(cancel, create)
        self.assertEqual(cancel[0][0], "ok")
        self.assertEqual(create[0][0], "ok")
        statuses = Counter(
            Reservation.objects.filter(buyer=self.buyer).values_list("status", flat=True)
        )
        self.assertEqual(
            statuses,
            Counter({ReservationStatus.CANCELLED_BY_BUYER: 1, ReservationStatus.CONFIRMED: 1}),
        )
        self.assertEqual(self._available(), 7)
        assert_stock_invariant(self.item)

    # h) El vendedor libera mientras publica otra venta suya ---------------------------------

    def test_seller_release_and_publish_in_parallel_do_not_deadlock(self):
        reservation, _ = reserve(self.buyer, self.sale, [(self.item, 2)])
        backdate(reservation, minutes=31)
        draft = ScheduledSale.objects.create(
            seller=self.seller,
            title="Borrador",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            status=SaleStatus.DRAFT,
            starts_at=timezone.now() + timedelta(hours=1),
            ends_at=timezone.now() + timedelta(hours=3),
        )
        SaleItem.objects.create(
            sale=draft, name="Cookie", unit_price="0.75", initial_stock=5, available_stock=5
        )

        with pause_before_audit(services, "RESERVATION_RELEASED") as (reached, go):
            release_thread, release = start_worker(
                lambda: services.release_reservation_by_seller(
                    self.seller, reservation.id, reason="No llegó"
                )
            )
            assert reached.wait(THREAD_TIMEOUT), "release no llegó a auditar"
            publish_thread, publish = start_worker(
                lambda: sales_services.publish_sale(self.seller, draft.id)
            )
            wait_for_lock_waiter()
            go.set()
            join_all(release_thread, publish_thread)

        assert_no_exception(release, publish)
        self.assertEqual((release[0][0], publish[0][0]), ("ok", "ok"))
        reservation.refresh_from_db()
        draft.refresh_from_db()
        self.assertEqual(reservation.status, ReservationStatus.CANCELLED_BY_SELLER)
        self.assertEqual(draft.status, SaleStatus.PUBLISHED)
        self.assertEqual(SellerProfile.objects.get(pk=self.seller.pk).releases_count, 1)
        self.assertEqual(self._available(), 10)

    # i) El vendedor libera mientras edita la misma venta ------------------------------------

    def test_seller_release_and_update_sale_in_parallel_do_not_deadlock(self):
        """Protege el modo del lock de User en release: sales.update_sale bloquea la venta y
        DESPUÉS audita (KEY SHARE sobre el User del vendedor). Si release tomara FOR UPDATE sobre
        ese User antes de la venta, ambos formarían un ciclo."""
        reservation, _ = reserve(self.buyer, self.sale, [(self.item, 2)])
        backdate(reservation, minutes=31)

        with pause_before_audit(sales_services, "SALE_UPDATED") as (reached, go):
            update_thread, update = start_worker(
                lambda: sales_services.update_sale(self.seller, self.sale.id, title="Nuevo título")
            )
            assert reached.wait(THREAD_TIMEOUT), "update_sale no llegó a auditar"
            release_thread, release = start_worker(
                lambda: services.release_reservation_by_seller(
                    self.seller, reservation.id, reason="No llegó"
                )
            )
            wait_for_lock_waiter()
            go.set()
            join_all(update_thread, release_thread)

        assert_no_exception(update, release)
        self.assertEqual((update[0][0], release[0][0]), ("ok", "ok"))
        self.sale.refresh_from_db()
        reservation.refresh_from_db()
        self.assertEqual(self.sale.title, "Nuevo título")
        self.assertEqual(reservation.status, ReservationStatus.CANCELLED_BY_SELLER)


class CancelSaleRaceTests(TransactionTestCase):
    """sales.cancel_sale frente a publish_sale y a create_reservation sobre la misma venta."""

    def setUp(self):
        self.seller = _make_seller("cancel@example.com", "Ventas Canceladas")
        self.seller_user = self.seller.user
        self.buyer = _make_buyer("comprador-cancel@example.com")
        self.other_buyer = _make_buyer("otro-cancel@example.com")

    def _sale(self, **overrides) -> ScheduledSale:
        data = {
            "seller": self.seller,
            "title": "Venta",
            "location_text": "Cafetería",
            "accepted_payment_methods": ["CASH"],
            **active_sale_times(),
        }
        data.update(overrides)
        return ScheduledSale.objects.create(**data)

    def _item(self, sale, stock=10) -> SaleItem:
        return SaleItem.objects.create(
            sale=sale, name="Brownie", unit_price="1.50", initial_stock=stock, available_stock=stock
        )

    def _assert_no_confirmed_in_cancelled_sale(self, sale, *items):
        sale.refresh_from_db()
        self.assertEqual(sale.status, SaleStatus.CANCELLED)
        self.assertFalse(
            Reservation.objects.filter(sale=sale, status=ReservationStatus.CONFIRMED).exists()
        )
        for item in items:
            item.refresh_from_db()
            self.assertEqual(item.available_stock, item.initial_stock)
        assert_stock_invariant(*items)

    # j) cancel_sale vs publish_sale del mismo borrador --------------------------------------

    def test_cancel_and_publish_of_the_same_draft_do_not_deadlock(self):
        draft = self._sale(
            status=SaleStatus.DRAFT,
            starts_at=timezone.now() + timedelta(hours=1),
            ends_at=timezone.now() + timedelta(hours=3),
        )
        self._item(draft)

        with pause_before_audit(sales_services, "SALE_CANCELLED") as (reached, go):
            cancel_thread, cancel = start_worker(
                lambda: sales_services.cancel_sale(
                    draft.id, actor=self.seller_user, seller_profile=self.seller
                )
            )
            assert reached.wait(THREAD_TIMEOUT), "cancel_sale no llegó a auditar"
            publish_thread, publish = start_worker(
                lambda: sales_services.publish_sale(self.seller, draft.id)
            )
            wait_for_lock_waiter()
            go.set()
            join_all(cancel_thread, publish_thread)

        assert_no_exception(cancel, publish)
        self.assertEqual(cancel[0][0], "ok")
        # publish espera a cancel y ve el borrador ya cancelado.
        self.assertEqual(publish[0], ("domain", "SALE_PHASE_INVALID"))
        draft.refresh_from_db()
        self.assertEqual(draft.status, SaleStatus.CANCELLED)

    # B1) cancel_sale gana el lock de la venta -----------------------------------------------

    def test_cancel_sale_first_then_reservation_is_rejected(self):
        sale = self._sale(status=SaleStatus.PUBLISHED)
        item = self._item(sale)
        earlier, _ = reserve(self.other_buyer, sale, [(item, 2)])

        with pause_before_audit(sales_services, "SALE_CANCELLED") as (reached, go):
            cancel_thread, cancel = start_worker(
                lambda: sales_services.cancel_sale(
                    sale.id, actor=self.seller_user, seller_profile=self.seller
                )
            )
            assert reached.wait(THREAD_TIMEOUT), "cancel_sale no llegó a auditar"
            create_thread, create = start_worker(lambda: reserve(self.buyer, sale, [(item, 3)]))
            wait_for_lock_waiter()
            go.set()
            join_all(cancel_thread, create_thread)

        assert_no_exception(cancel, create)
        self.assertEqual(cancel[0][0], "ok")
        self.assertEqual(create[0], ("domain", "SALE_PHASE_INVALID"))
        self.assertFalse(Reservation.objects.filter(buyer=self.buyer).exists())
        earlier.refresh_from_db()
        self.assertEqual(earlier.status, ReservationStatus.CANCELLED_BY_SELLER)
        self._assert_no_confirmed_in_cancelled_sale(sale, item)

    # B2) create_reservation gana el lock de la venta ----------------------------------------

    def test_reservation_first_then_cancel_sale_cancels_it(self):
        sale = self._sale(status=SaleStatus.PUBLISHED)
        item = self._item(sale)

        with pause_before_audit(services, "RESERVATION_CREATED") as (reached, go):
            create_thread, create = start_worker(lambda: reserve(self.buyer, sale, [(item, 3)]))
            assert reached.wait(THREAD_TIMEOUT), "create_reservation no llegó a auditar"
            cancel_thread, cancel = start_worker(
                lambda: sales_services.cancel_sale(
                    sale.id, actor=self.seller_user, seller_profile=self.seller
                )
            )
            wait_for_lock_waiter()
            go.set()
            join_all(create_thread, cancel_thread)

        assert_no_exception(create, cancel)
        self.assertEqual((create[0][0], cancel[0][0]), ("ok", "ok"))
        created = create[0][1][0]
        created.refresh_from_db()
        self.assertEqual(created.status, ReservationStatus.CANCELLED_BY_SELLER)
        self._assert_no_confirmed_in_cancelled_sale(sale, item)

    # B3) Variante con Barrier, repetida -----------------------------------------------------

    def test_reserve_and_cancel_sale_with_barrier_never_leave_confirmed(self):
        outcomes = Counter()
        for _ in range(10):
            sale = self._sale(status=SaleStatus.PUBLISHED)
            item = self._item(sale)
            results = run_concurrently(
                lambda sale=sale, item=item: reserve(self.buyer, sale, [(item, 1)]),
                lambda sale=sale: sales_services.cancel_sale(
                    sale.id, actor=self.seller_user, seller_profile=self.seller
                ),
            )
            create_result, cancel_result = results
            self.assertEqual(cancel_result[0], "ok")
            # Si create ganó, su reserva existe y cancel_sale la canceló; si perdió, 409.
            if create_result[0] == "ok":
                outcomes["created_then_cancelled"] += 1
            else:
                self.assertEqual(create_result, ("domain", "SALE_PHASE_INVALID"))
                outcomes["rejected"] += 1
            self._assert_no_confirmed_in_cancelled_sale(sale, item)
        self.assertEqual(sum(outcomes.values()), 10)
