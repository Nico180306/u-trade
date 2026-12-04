"""Django Admin de reportes: campos de solo lectura y acciones de resolución auditadas.

Gestión exclusiva desde Admin (blueprint §3). Ningún reporte se crea, edita ni borra a mano: la
creación vive en reports.services.create_report (API) y las acciones ("Resolver", "Resolver y
ocultar reseña", "Descartar") piden una nota y delegan al 100% en reports.services.resolve_report
(Regla 1). Requieren el permiso `change` del modelo.
"""

from django.contrib import admin
from django.contrib.admin.views.main import ChangeList
from django.urls import reverse
from django.utils.html import format_html

from apps.reports import selectors, services
from apps.reports.models import Report, ReportStatus
from apps.reviews.admin import ModerateActionsMixin, ReadOnlyAdminMixin, ask_reason_or_apply

REPORT_ADMIN_FIELDS = (
    "id",
    "reporter",
    "target_type",
    "target_id",
    "target_summary",
    "category",
    "reason",
    "status",
    "resolved_at",
    "resolved_by",
    "resolution_note",
    "created_at",
    "updated_at",
)


class ReportChangeList(ChangeList):
    """Precarga en bloque los objetivos de la página visible para evitar consultas N+1."""

    def get_results(self, request):
        super().get_results(request)
        targets = selectors.resolve_report_targets(self.result_list)
        for report in self.result_list:
            report._resolved_target = targets.get((report.target_type, report.target_id))


@admin.register(Report)
class ReportAdmin(ModerateActionsMixin, ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = REPORT_ADMIN_FIELDS
    readonly_fields = REPORT_ADMIN_FIELDS
    list_display = (
        "id",
        "target_type",
        "target_summary",
        "category",
        "status",
        "reporter",
        "created_at",
    )
    list_filter = ("status", "target_type", "category")
    list_select_related = ("reporter",)
    search_fields = ("reporter__email", "target_id")
    ordering = ("-created_at",)
    actions = ("resolve_reports", "resolve_reports_hiding_review", "dismiss_reports")

    def get_changelist(self, request, **kwargs):
        return ReportChangeList

    @admin.display(description="Objetivo reportado")
    def target_summary(self, obj: Report):
        if hasattr(obj, "_resolved_target"):
            summary = obj._resolved_target
        else:
            summary = selectors.resolve_report_targets([obj]).get((obj.target_type, obj.target_id))
        if summary is None:
            return f"Objeto eliminado ({obj.target_id})"
        url = reverse(summary.admin_url_name, args=[obj.target_id])
        return format_html('<a href="{}">{}</a>', url, summary.label)

    def _resolve(self, request, queryset, status, *, hide_review=False, action, title, submit):
        return ask_reason_or_apply(
            self,
            request,
            queryset,
            action=action,
            title=title,
            intro="Solo cambiarán los reportes abiertos. La nota queda en el reporte.",
            submit=submit,
            apply=lambda report, note: services.resolve_report(
                report.pk,
                admin_user=request.user,
                status=status,
                resolution_note=note,
                hide_review=hide_review,
            ),
        )

    @admin.action(description="Resolver reportes…", permissions=["moderate"])
    def resolve_reports(self, request, queryset):
        return self._resolve(
            request,
            queryset,
            ReportStatus.RESOLVED,
            action="resolve_reports",
            title="Resolver reportes",
            submit="Resolver",
        )

    @admin.action(description="Resolver y ocultar la reseña reportada…", permissions=["moderate"])
    def resolve_reports_hiding_review(self, request, queryset):
        return self._resolve(
            request,
            queryset,
            ReportStatus.RESOLVED,
            hide_review=True,
            action="resolve_reports_hiding_review",
            title="Resolver y ocultar reseñas",
            submit="Resolver y ocultar",
        )

    @admin.action(description="Descartar reportes…", permissions=["moderate"])
    def dismiss_reports(self, request, queryset):
        return self._resolve(
            request,
            queryset,
            ReportStatus.DISMISSED,
            action="dismiss_reports",
            title="Descartar reportes",
            submit="Descartar",
        )
