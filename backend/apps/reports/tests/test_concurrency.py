"""Concurrencia real de reportes (TransactionTestCase + hilos, Regla 7).

e) Dos reportes duplicados simultáneos (mismo reportante y objetivo) → {ok: 1,
   REPORT_ALREADY_EXISTS: 1}. La protección es el UNIQUE parcial sobre reportes OPEN más el
   savepoint que traduce su IntegrityError: la segunda transacción espera en el índice a que la
   primera confirme (lock_waiters() >= 1) y recibe la violación. No hay exists() previo.
"""

from collections import Counter

from django.test import TransactionTestCase

from apps.reports import services
from apps.reports.models import Report, ReportStatus, ReportTargetType
from apps.reservations.tests.conftest import _make_buyer, _make_seller
from apps.reservations.tests.test_concurrency import outcome_counts, run_concurrently
from apps.reviews.tests.test_concurrency import interleave, pause_first_call, results_counter


class DuplicateReportTests(TransactionTestCase):
    def setUp(self):
        self.seller = _make_seller("vendedor-rep@example.com", "Reportado")
        self.reporter = _make_buyer("reportante@example.com")

    def report(self, reason="No entregó lo publicado."):
        return lambda: services.create_report(
            self.reporter,
            target_type=ReportTargetType.SELLER,
            target_id=self.seller.id,
            category="FRAUD",
            reason=reason,
        )

    def test_interleaved_duplicate_reports_create_one(self):
        """T1 inserta y se pausa antes del AuditLog (sin confirmar). T2 queda esperando en el
        índice único parcial; al confirmar T1 recibe la violación → 409."""
        with pause_first_call(services, "record_audit") as pause:
            r1, r2, blocked = interleave(self.report(), self.report("Otra vez."), pause=pause)

        self.assertTrue(blocked, "T2 debió esperar en el índice único parcial")
        self.assertEqual(results_counter(r1, r2), Counter({"ok": 1, "REPORT_ALREADY_EXISTS": 1}))
        self.assertEqual(Report.objects.filter(status=ReportStatus.OPEN).count(), 1)

    def test_simultaneous_duplicate_reports_create_one(self):
        results = run_concurrently(self.report(), self.report("Duplicado."))
        self.assertEqual(outcome_counts(results), Counter({"ok": 1, "REPORT_ALREADY_EXISTS": 1}))
        self.assertEqual(Report.objects.count(), 1)

    def test_simultaneous_reports_from_different_users_both_succeed(self):
        other = _make_buyer("otro-reportante@example.com")
        results = run_concurrently(
            self.report(),
            lambda: services.create_report(
                other,
                target_type=ReportTargetType.SELLER,
                target_id=self.seller.id,
                category="SPAM",
                reason="Spam.",
            ),
        )
        self.assertEqual(outcome_counts(results), Counter({"ok": 2}))
        self.assertEqual(Report.objects.count(), 2)
