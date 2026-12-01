"""Django Admin de reservas: 100% solo lectura, sin acciones (Regla 1).

No existe acción manual de NO_SHOW: ese estado es automático (materialize_no_shows). `qr_nonce`
se excluye siempre: es material del QR firmado y no debe mostrarse.
"""

from django.contrib import admin

from apps.reservations.models import Reservation, ReservationItem

RESERVATION_ADMIN_FIELDS = (
    "id",
    "sale",
    "buyer",
    "client_request_id",
    "public_code",
    "status",
    "total_amount_snapshot",
    "delivered_at",
    "delivered_by",
    "cancelled_at",
    "cancellation_reason",
    "created_at",
    "updated_at",
)
RESERVATION_ITEM_ADMIN_FIELDS = (
    "id",
    "reservation",
    "sale_item",
    "item_name_snapshot",
    "unit_price_snapshot",
    "quantity",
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


class ReservationItemInline(ReadOnlyAdminMixin, admin.TabularInline):
    model = ReservationItem
    extra = 0
    can_delete = False
    fields = ("sale_item", "item_name_snapshot", "unit_price_snapshot", "quantity")
    readonly_fields = fields


@admin.register(Reservation)
class ReservationAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    list_display = ("public_code", "sale", "buyer", "status", "total_amount_snapshot", "created_at")
    list_filter = ("status",)
    search_fields = ("public_code", "sale__title")
    ordering = ("-created_at",)
    list_select_related = ("sale", "buyer")
    fields = RESERVATION_ADMIN_FIELDS
    readonly_fields = RESERVATION_ADMIN_FIELDS
    exclude = ("qr_nonce",)
    inlines = (ReservationItemInline,)


@admin.register(ReservationItem)
class ReservationItemAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    list_display = ("item_name_snapshot", "reservation", "quantity", "unit_price_snapshot")
    search_fields = ("item_name_snapshot", "reservation__public_code")
    list_select_related = ("reservation",)
    fields = RESERVATION_ITEM_ADMIN_FIELDS
    readonly_fields = RESERVATION_ITEM_ADMIN_FIELDS
