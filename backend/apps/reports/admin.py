"""Django Admin de reportes: campos de solo lectura y acciones de resolución auditadas.

Gestión exclusiva desde Admin (blueprint §3). Ningún reporte se crea, edita ni borra a mano: la
creación vive en reports.services.create_report (API) y las acciones ("Resolver", "Resolver y
ocultar reseña", "Descartar") piden una nota y delegan al 100% en reports.services.resolve_report
(Regla 1). Requieren el permiso `change` del modelo.
"""

from django.contrib import admin

from apps.reports import services
from apps.reports.models import Report, ReportStatus
from apps.reviews.admin import ModerateActionsMixin, ReadOnlyAdminMixin, ask_reason_or_apply

REPORT_ADMIN_FIELDS = (
    "id",
    "reporter",
    "target_type",
    "target_id",
    "category",
    "reason",
    "status",
    "resolved_at",
    "resolved_by",
    "resolution_note",
    "created_at",
    "updated_at",
)


@admin.register(Report)
class ReportAdmin(ModerateActionsMixin, ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = REPORT_ADMIN_FIELDS
    readonly_fields = REPORT_ADMIN_FIELDS
    list_display = ("id", "target_type", "category", "status", "reporter", "created_at")
    list_filter = ("status", "target_type", "category")
    list_select_related = ("reporter",)
    search_fields = ("reporter__email", "target_id")
    ordering = ("-created_at",)
    actions = ("resolve_reports", "resolve_reports_hiding_review", "dismiss_reports")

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
