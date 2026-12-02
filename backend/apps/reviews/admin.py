"""Django Admin de reseñas: solo lectura.

Ninguna reseña se crea, edita ni borra a mano: la creación vive en reviews.services.create_review
(API del comprador) y la moderación (ocultar/restaurar) en reviews.services.moderate_review, que
recalcula avg_rating / reviews_count en la misma transacción (Regla 1).
"""

from django.contrib import admin

from apps.reviews.models import Review

REVIEW_ADMIN_FIELDS = (
    "id",
    "reservation",
    "seller",
    "buyer",
    "rating",
    "comment",
    "hidden_at",
    "hidden_by",
    "hide_reason",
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


@admin.register(Review)
class ReviewAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = REVIEW_ADMIN_FIELDS
    readonly_fields = REVIEW_ADMIN_FIELDS
    list_display = ("id", "seller", "buyer", "rating", "created_at", "hidden_at")
    list_filter = ("rating", ("hidden_at", admin.EmptyFieldListFilter))
    list_select_related = ("seller", "buyer")
    search_fields = ("seller__venture_name", "buyer__email", "reservation__public_code")
    ordering = ("-created_at",)
