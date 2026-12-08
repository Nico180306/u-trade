"""Concurrencia real de reseñas (TransactionTestCase + hilos, Regla 7).

Mismo patrón que apps/reservations y apps/penalties: Barrier para arrancar a la vez; para los
intercalados deterministas, Event + espera de una condición en pg_stat_activity (nunca sleep);
connection.close() en el finally de cada hilo (start_worker / run_concurrently) y join con
timeout. Un deadlock aparece como OperationalError (40P01) en el resultado del hilo y falla.

a) Dos compradores reseñan al mismo vendedor a la vez → avg_rating y reviews_count exactos
   (SellerProfile FOR UPDATE evita la actualización perdida del agregado).
b) Dos POST simultáneos sobre la misma reserva → {ok: 1, REVIEW_ALREADY_EXISTS: 1}.
c) El mismo comprador reseña dos reservas distintas del mismo vendedor a la vez → solo 1 por el
   cooldown (User FOR UPDATE + SellerProfile FOR UPDATE serializan la decisión).
d) Ocultar una reseña a la vez que llega una nueva del mismo vendedor → rating final correcto.

Los intercalados pausan al primer hilo DENTRO de su transacción (con sus locks tomados) en el punto
exacto donde la protección importa; el segundo hilo debe quedar esperando un lock
(lock_waiters() >= 1). Sin la protección, el segundo no espera y el resultado final es incorrecto.
"""

import threading
import uuid
from collections import Counter
from contextlib import contextmanager
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.test import TransactionTestCase

from apps.penalties.tests.test_concurrency import assert_ok, lock_waiters, wait_until
from apps.reservations.models import Reservation, ReservationItem, ReservationStatus
from apps.reservations.services import generate_public_code
from apps.reservations.tests.conftest import _make_buyer, _make_seller
from apps.reservations.tests.test_concurrency import (
    THREAD_TIMEOUT,
    join_all,
    outcome_counts,
    run_concurrently,
    start_worker,
)
from apps.reviews import services
from apps.reviews.models import Review
from apps.reviews.tests.conftest import closed_sale_times
from apps.sales.models import SaleItem, ScheduledSale
from apps.sellers.models import SellerProfile


@contextmanager
def pause_first_call(module, name: str, *, after: bool = False):
    """Pausa la PRIMERA llamada a `module.name` (antes o después de ejecutarla) hasta que el
    test la libere. Las llamadas siguientes pasan sin pausa."""
    reached, release = threading.Event(), threading.Event()
    real = getattr(module, name)
    first = threading.Lock()

    def paused(*args, **kwargs):
        is_first = first.acquire(blocking=False)
        if is_first and not after:
            reached.set()
            assert release.wait(THREAD_TIMEOUT), "El test nunca liberó la pausa"
        result = real(*args, **kwargs)
        if is_first and after:
            reached.set()
            assert release.wait(THREAD_TIMEOUT), "El test nunca liberó la pausa"
        return result

    with mock.patch.object(module, name, paused):
        try:
            yield reached, release
        finally:
            release.set()


def interleave(first_fn, second_fn, *, pause):
    """Arranca `first_fn`, espera a que llegue a la pausa, arranca `second_fn`, espera a que el
    segundo quede bloqueado en un lock (o termine, si nada lo protege) y libera al primero."""
    reached, release = pause
    t1, r1 = start_worker(first_fn)
    assert reached.wait(THREAD_TIMEOUT), "El primer hilo no llegó a la pausa"
    t2, r2 = start_worker(second_fn)
    wait_until(
        lambda: lock_waiters() >= 1 or not t2.is_alive(),
        what="el segundo hilo espera un lock o termina",
    )
    second_was_blocked = t2.is_alive()
    release.set()
    join_all(t1, t2)
    return r1, r2, second_was_blocked


def results_counter(*results) -> Counter:
    return outcome_counts([result[0] for result in results])


class ReviewConcurrencyMixin:
    def setUp(self):
        self.seller = _make_seller("vendedor-rev@example.com", "Reseñas Concurrentes")
        self.buyer_a = _make_buyer("a-rev@example.com")
        self.buyer_b = _make_buyer("b-rev@example.com")
        self.buyer_c = _make_buyer("c-rev@example.com")
        self.admin = _make_buyer("admin-rev@example.com")
        self.admin.is_staff = True
        self.admin.save(update_fields=["is_staff"])

    def delivered(self, buyer) -> Reservation:
        """Reserva DELIVERED en una venta CLOSED propia del vendedor."""
        times = closed_sale_times()
        sale = ScheduledSale.objects.create(
            seller=self.seller,
            title="Venta cerrada",
            location_text="Cafetería",
            accepted_payment_methods=["CASH"],
            **times,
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
            status=ReservationStatus.DELIVERED,
            delivered_at=times["ends_at"] - timedelta(minutes=30),
        )
        ReservationItem.objects.create(
            reservation=reservation,
            sale_item=item,
            item_name_snapshot=item.name,
            unit_price_snapshot=item.unit_price,
            quantity=1,
        )
        return reservation

    def review(self, buyer, reservation, rating):
        return lambda: services.create_review(buyer, reservation.id, rating=rating)

    def reputation(self) -> tuple[Decimal, int]:
        profile = SellerProfile.objects.get(pk=self.seller.pk)
        return profile.avg_rating, profile.reviews_count

    def assert_reputation_matches_rows(self):
        """avg_rating / reviews_count coinciden con las filas visibles reales."""
        ratings = list(
            Review.objects.filter(seller=self.seller, hidden_at__isnull=True).values_list(
                "rating", flat=True
            )
        )
        expected_avg = (
            (Decimal(sum(ratings)) / len(ratings)).quantize(Decimal("0.01"))
            if ratings
            else Decimal("0.00")
        )
        self.assertEqual(self.reputation(), (expected_avg, len(ratings)))


# --- a) Dos compradores, mismo vendedor ------------------------------------------------------


class TwoBuyersSameSellerTests(ReviewConcurrencyMixin, TransactionTestCase):
    def test_interleaved_reviews_do_not_lose_rating_updates(self):
        """T1 calcula el agregado (sin la reseña de T2) y se pausa antes de guardarlo. Con el
        lock del perfil, T2 espera y luego ve la reseña de T1. Sin él, T2 guarda (2.00, 1) y T1
        lo pisa con (5.00, 1): actualización perdida."""
        res_a, res_b = self.delivered(self.buyer_a), self.delivered(self.buyer_b)

        with pause_first_call(services, "_visible_rating_stats", after=True) as pause:
            r1, r2, blocked = interleave(
                self.review(self.buyer_a, res_a, 5),
                self.review(self.buyer_b, res_b, 2),
                pause=pause,
            )

        assert_ok(r1, r2)
        self.assertTrue(blocked, "T2 debió esperar el lock del SellerProfile")
        self.assertEqual(self.reputation(), (Decimal("3.50"), 2))
        self.assert_reputation_matches_rows()

    def test_simultaneous_reviews_from_many_buyers_keep_exact_reputation(self):
        buyers = [self.buyer_a, self.buyer_b, self.buyer_c]
        ratings = [5, 4, 2]
        reservations = [self.delivered(buyer) for buyer in buyers]

        results = run_concurrently(
            *[
                self.review(buyer, reservation, rating)
                for buyer, reservation, rating in zip(buyers, reservations, ratings, strict=True)
            ]
        )

        self.assertEqual(outcome_counts(results), Counter({"ok": 3}))
        self.assertEqual(self.reputation(), (Decimal("3.67"), 3))
        self.assert_reputation_matches_rows()


# --- b) Doble POST sobre la misma reserva ----------------------------------------------------


class SameReservationTwiceTests(ReviewConcurrencyMixin, TransactionTestCase):
    def test_interleaved_double_submit_creates_one_review(self):
        """T1 se pausa justo antes del INSERT, con las guardias ya superadas. Con el lock del
        comprador, T2 espera y luego ve la reseña: 409. Sin locks, T2 también supera las
        guardias; el OneToOne + savepoint lo convierte en 409 (defensa en profundidad)."""
        reservation = self.delivered(self.buyer_a)

        with pause_first_call(services, "_insert_review") as pause:
            r1, r2, blocked = interleave(
                self.review(self.buyer_a, reservation, 5),
                self.review(self.buyer_a, reservation, 1),
                pause=pause,
            )

        self.assertTrue(blocked)
        self.assertEqual(results_counter(r1, r2), Counter({"ok": 1, "REVIEW_ALREADY_EXISTS": 1}))
        self.assertEqual(Review.objects.filter(reservation=reservation).count(), 1)
        self.assertEqual(self.reputation(), (Decimal("5.00"), 1))

    def test_simultaneous_double_submit_creates_one_review(self):
        reservation = self.delivered(self.buyer_a)
        results = run_concurrently(
            self.review(self.buyer_a, reservation, 5), self.review(self.buyer_a, reservation, 4)
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 1, "REVIEW_ALREADY_EXISTS": 1}))
        self.assertEqual(Review.objects.filter(reservation=reservation).count(), 1)
        self.assert_reputation_matches_rows()


# --- c) Mismo comprador, dos reservas del mismo vendedor -------------------------------------


class SameBuyerTwoReservationsTests(ReviewConcurrencyMixin, TransactionTestCase):
    def test_interleaved_reviews_respect_the_cooldown(self):
        """T1 se pausa antes del INSERT. T2 (otra reserva, mismo vendedor) debe esperar y luego
        ver la reseña de T1 en el cooldown. Sin locks, ambos ven "sin reseñas" y crean dos."""
        first, second = self.delivered(self.buyer_a), self.delivered(self.buyer_a)

        with pause_first_call(services, "_insert_review") as pause:
            r1, r2, blocked = interleave(
                self.review(self.buyer_a, first, 5),
                self.review(self.buyer_a, second, 1),
                pause=pause,
            )

        self.assertTrue(blocked)
        self.assertEqual(results_counter(r1, r2), Counter({"ok": 1, "SELLER_COOLDOWN_30D": 1}))
        self.assertEqual(Review.objects.filter(buyer=self.buyer_a).count(), 1)
        self.assertEqual(self.reputation(), (Decimal("5.00"), 1))

    def test_simultaneous_reviews_respect_the_cooldown(self):
        first, second = self.delivered(self.buyer_a), self.delivered(self.buyer_a)
        results = run_concurrently(
            self.review(self.buyer_a, first, 5), self.review(self.buyer_a, second, 3)
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 1, "SELLER_COOLDOWN_30D": 1}))
        self.assertEqual(Review.objects.filter(buyer=self.buyer_a).count(), 1)
        self.assert_reputation_matches_rows()


# --- d) Moderación vs reseña nueva -----------------------------------------------------------


class ModerationVersusNewReviewTests(ReviewConcurrencyMixin, TransactionTestCase):
    def setUp(self):
        super().setUp()
        self.good = services.create_review(self.buyer_a, self.delivered(self.buyer_a).id, rating=5)
        self.bad = services.create_review(self.buyer_b, self.delivered(self.buyer_b).id, rating=1)
        assert self.reputation() == (Decimal("3.00"), 2)

    def hide_bad(self):
        return lambda: services.moderate_review(
            self.bad.id, admin_user=self.admin, hidden=True, reason="Lenguaje ofensivo."
        )

    def test_hide_paused_before_saving_then_new_review(self):
        """La moderación calcula (5.00, 1) y se pausa. Sin el lock del perfil en
        moderate_review, la reseña nueva guarda (2.67, 3) contando la oculta y la moderación la
        pisa con (5.00, 1). Correcto: 5 + 2 visibles → (3.50, 2)."""
        reservation_c = self.delivered(self.buyer_c)

        with pause_first_call(services, "_visible_rating_stats", after=True) as pause:
            r1, r2, blocked = interleave(
                self.hide_bad(), self.review(self.buyer_c, reservation_c, 2), pause=pause
            )

        assert_ok(r1, r2)
        self.assertTrue(blocked)
        self.assertEqual(self.reputation(), (Decimal("3.50"), 2))
        self.assert_reputation_matches_rows()

    def test_new_review_paused_before_saving_then_hide(self):
        """Orden inverso: la reseña nueva calcula (2.67, 3) y se pausa; la moderación espera y
        al final ve la reseña nueva y la oculta ya aplicada → (3.50, 2)."""
        reservation_c = self.delivered(self.buyer_c)

        with pause_first_call(services, "_visible_rating_stats", after=True) as pause:
            r1, r2, blocked = interleave(
                self.review(self.buyer_c, reservation_c, 2), self.hide_bad(), pause=pause
            )

        assert_ok(r1, r2)
        self.assertTrue(blocked)
        self.assertEqual(self.reputation(), (Decimal("3.50"), 2))
        self.assert_reputation_matches_rows()

    def test_simultaneous_hide_and_new_review(self):
        reservation_c = self.delivered(self.buyer_c)
        results = run_concurrently(self.hide_bad(), self.review(self.buyer_c, reservation_c, 2))
        self.assertEqual(outcome_counts(results), Counter({"ok": 2}))
        self.assertEqual(self.reputation(), (Decimal("3.50"), 2))
        self.assert_reputation_matches_rows()
