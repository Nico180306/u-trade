"""Django Admin de reportes: solo lectura (gestión exclusiva desde Admin, blueprint §3).

Ningún reporte se crea, edita ni borra a mano: la creación vive en reports.services.create_report
(API) y la resolución en reports.services.resolve_report (Regla 1).
"""

from django.contrib import admin

from apps.reports.models import Report
from apps.reviews.admin import ReadOnlyAdminMixin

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
class ReportAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = REPORT_ADMIN_FIELDS
    readonly_fields = REPORT_ADMIN_FIELDS
    list_display = ("id", "target_type", "category", "status", "reporter", "created_at")
    list_filter = ("status", "target_type", "category")
    list_select_related = ("reporter",)
    search_fields = ("reporter__email", "target_id")
    ordering = ("-created_at",)
