"""Django Admin de reseñas: campos de solo lectura y acciones de moderación auditadas.

Ninguna reseña se crea, edita ni borra a mano: la creación vive en reviews.services.create_review
(API del comprador). Las únicas acciones ("Ocultar" y "Restaurar") piden un motivo y delegan al
100% en reviews.services.moderate_review, que recalcula avg_rating / reviews_count en la misma
transacción (Regla 1): admin.py nunca muta estado. Requieren el permiso `change` del modelo (los
superusuarios lo tienen), aunque el formulario de edición siga deshabilitado.

Los helpers de este módulo (formulario de motivo, mixins) los reutiliza apps/reports/admin.py.
"""

from django import forms
from django.contrib import admin, messages
from django.contrib.admin.helpers import ACTION_CHECKBOX_NAME
from django.template.response import TemplateResponse

from apps.core.exceptions import DomainError
from apps.reviews import services
from apps.reviews.models import HIDE_REASON_MAX_LENGTH, Review

REASON_FORM_TEMPLATE = "admin/reviews/reason_form.html"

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


class ReasonForm(forms.Form):
    reason = forms.CharField(
        label="Motivo",
        widget=forms.Textarea(attrs={"rows": 4, "cols": 80}),
        max_length=HIDE_REASON_MAX_LENGTH,
        help_text="Queda en el historial de moderación (AuditLog).",
    )


class ReadOnlyAdminMixin:
    actions = None

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class ModerateActionsMixin:
    """Permiso `moderate` de las acciones = permiso `change` del modelo."""

    def has_moderate_permission(self, request) -> bool:
        opts = self.model._meta
        return request.user.has_perm(f"{opts.app_label}.change_{opts.model_name}")


def ask_reason_or_apply(modeladmin, request, queryset, *, action, title, intro, submit, apply):
    """Muestra el formulario de motivo; al enviarlo aplica `apply(obj, reason)` a cada objeto
    (cada uno en su propia transacción de servicio) y reporta éxitos y errores de dominio.
    Devuelve None para volver al listado."""
    form = ReasonForm(request.POST if "apply" in request.POST else None)
    if "apply" in request.POST and form.is_valid():
        done, errors = 0, []
        for obj in queryset:
            try:
                apply(obj, form.cleaned_data["reason"])
                done += 1
            except DomainError as exc:
                errors.append(f"{obj.pk}: {exc.message}")
        if done:
            modeladmin.message_user(request, f"{done} elemento(s) procesado(s).", messages.SUCCESS)
        for error in errors:
            modeladmin.message_user(request, error, messages.ERROR)
        return None
    context = {
        **modeladmin.admin_site.each_context(request),
        "title": title,
        "intro": intro,
        "submit_label": submit,
        "action": action,
        "opts": modeladmin.model._meta,
        "queryset": queryset,
        "form": form,
        "action_checkbox_name": ACTION_CHECKBOX_NAME,
    }
    return TemplateResponse(request, REASON_FORM_TEMPLATE, context)


@admin.register(Review)
class ReviewAdmin(ModerateActionsMixin, ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = REVIEW_ADMIN_FIELDS
    readonly_fields = REVIEW_ADMIN_FIELDS
    list_display = ("id", "seller", "buyer", "rating", "created_at", "hidden_at")
    list_filter = ("rating", ("hidden_at", admin.EmptyFieldListFilter))
    list_select_related = ("seller", "buyer")
    search_fields = ("seller__venture_name", "buyer__email", "reservation__public_code")
    ordering = ("-created_at",)
    actions = ("hide_reviews", "restore_reviews")

    def _moderate(self, request, queryset, *, hidden: bool, action, title, intro, submit):
        return ask_reason_or_apply(
            self,
            request,
            queryset,
            action=action,
            title=title,
            intro=intro,
            submit=submit,
            apply=lambda review, reason: services.moderate_review(
                review.pk, admin_user=request.user, hidden=hidden, reason=reason
            ),
        )

    @admin.action(description="Ocultar reseñas seleccionadas…", permissions=["moderate"])
    def hide_reviews(self, request, queryset):
        return self._moderate(
            request,
            queryset,
            hidden=True,
            action="hide_reviews",
            title="Ocultar reseñas",
            intro="Dejarán de mostrarse y de contar en la calificación del emprendimiento.",
            submit="Ocultar",
        )

    @admin.action(description="Restaurar reseñas seleccionadas…", permissions=["moderate"])
    def restore_reviews(self, request, queryset):
        return self._moderate(
            request,
            queryset,
            hidden=False,
            action="restore_reviews",
            title="Restaurar reseñas",
            intro="Volverán a mostrarse y a contar en la calificación del emprendimiento.",
            submit="Restaurar",
        )
