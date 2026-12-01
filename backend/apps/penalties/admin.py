"""Django Admin de penalizaciones: solo lectura.

Ningún strike, suspensión o disputa se crea ni se edita a mano: el estado NO_SHOW y sus strikes
son 100% automáticos (materialize_no_shows). Las acciones auditadas de anulación y resolución de
disputas se añaden delegando en penalties.services (Regla 1), nunca mutando aquí.
"""

from django.contrib import admin

from apps.penalties.models import NoShowDispute, UserPenaltyStrike, UserSuspension

STRIKE_ADMIN_FIELDS = (
    "id",
    "user",
    "reservation",
    "reason",
    "created_at",
    "consumed_at",
    "suspension",
    "voided_at",
    "voided_by",
    "void_reason",
    "updated_at",
)
SUSPENSION_ADMIN_FIELDS = (
    "id",
    "user",
    "starts_at",
    "ends_at",
    "created_by",
    "lifted_at",
    "lifted_by",
    "lift_reason",
    "created_at",
    "updated_at",
)
DISPUTE_ADMIN_FIELDS = (
    "id",
    "strike",
    "reason",
    "status",
    "resolved_at",
    "resolved_by",
    "resolution_note",
    "created_at",
    "updated_at",
)


class ReadOnlyAdminMixin:
    actions = None

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(UserPenaltyStrike)
class UserPenaltyStrikeAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = STRIKE_ADMIN_FIELDS
    readonly_fields = STRIKE_ADMIN_FIELDS
    list_display = ("id", "user", "reservation", "created_at", "consumed_at", "voided_at")
    list_filter = ("reason",)
    list_select_related = ("user", "reservation")
    search_fields = ("user__email", "reservation__public_code")
    ordering = ("-created_at",)


@admin.register(UserSuspension)
class UserSuspensionAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = SUSPENSION_ADMIN_FIELDS
    readonly_fields = SUSPENSION_ADMIN_FIELDS
    list_display = ("id", "user", "starts_at", "ends_at", "created_by", "lifted_at")
    list_filter = ("created_by",)
    list_select_related = ("user",)
    search_fields = ("user__email",)
    ordering = ("-starts_at",)


@admin.register(NoShowDispute)
class NoShowDisputeAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = DISPUTE_ADMIN_FIELDS
    readonly_fields = DISPUTE_ADMIN_FIELDS
    list_display = ("id", "strike", "status", "created_at", "resolved_at")
    list_filter = ("status",)
    list_select_related = ("strike", "strike__user")
    search_fields = ("strike__user__email", "strike__reservation__public_code")
    ordering = ("-created_at",)
