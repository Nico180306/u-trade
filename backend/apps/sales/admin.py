"""Django Admin de ventas: solo lectura. La única acción de estado es cancelar, que delega en
sales.services.cancel_sale (Regla 1: el Admin nunca escribe con save() directo)."""

from django.contrib import admin, messages

from apps.core.exceptions import DomainError
from apps.sales import services
from apps.sales.models import SaleItem, ScheduledSale
from apps.sales.selectors import sale_phase


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return [field.name for field in self.model._meta.fields]


class SaleItemInline(admin.TabularInline):
    model = SaleItem
    extra = 0
    can_delete = False
    show_change_link = True
    fields = ("name", "unit_price", "initial_stock", "available_stock", "is_active")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(ScheduledSale)
class ScheduledSaleAdmin(ReadOnlyAdmin):
    list_display = ("title", "seller", "status", "phase", "starts_at", "ends_at")
    list_filter = ("status",)
    search_fields = ("title", "seller__venture_name")
    ordering = ("-starts_at",)
    list_select_related = ("seller",)
    inlines = (SaleItemInline,)
    actions = ("cancel_sales",)

    def has_change_permission(self, request, obj=None):
        """La lista conserva el permiso "change" que exige la acción de cancelar; el formulario
        de una venta concreta queda en solo lectura para que nadie la guarde sin services.py."""
        if obj is not None:
            return False
        return super().has_change_permission(request, obj)

    @admin.display(description="Fase")
    def phase(self, sale: ScheduledSale) -> str:
        return sale_phase(sale) or "—"

    @admin.action(description="Cancelar ventas seleccionadas", permissions=["change"])
    def cancel_sales(self, request, queryset):
        done = 0
        for sale in queryset:
            try:
                services.cancel_sale(sale.id, actor=request.user)
                done += 1
            except DomainError as exc:
                self.message_user(request, f"{sale.title}: {exc.message}", messages.ERROR)
        if done:
            self.message_user(request, f"{done} venta(s) cancelada(s).", messages.SUCCESS)


@admin.register(SaleItem)
class SaleItemAdmin(ReadOnlyAdmin):
    list_display = ("name", "sale", "unit_price", "available_stock", "initial_stock", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name", "sale__title")
    list_select_related = ("sale",)
