"""Django Admin de penalizaciones: campos de solo lectura y acciones auditadas.

Ningún strike, suspensión o disputa se crea ni se edita a mano: el estado NO_SHOW y sus strikes
son 100% automáticos (materialize_no_shows) y no existe acción manual de NO_SHOW. Las únicas
acciones (anular strike, aprobar/rechazar disputa) delegan en penalties.services.void_strike y
resolve_noshow_dispute (Regla 1): admin.py nunca muta estado. Requieren el permiso `change` del
modelo (los superusuarios lo tienen), aunque el formulario de edición siga deshabilitado.
"""

from django import forms
from django.contrib import admin, messages
from django.contrib.admin.helpers import ACTION_CHECKBOX_NAME
from django.template.response import TemplateResponse

from apps.core.exceptions import DomainError
from apps.penalties import services
from apps.penalties.models import (
    REASON_MAX_LENGTH,
    DisputeStatus,
    NoShowDispute,
    UserPenaltyStrike,
    UserSuspension,
)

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


class ReasonForm(forms.Form):
    reason = forms.CharField(
        label="Motivo",
        widget=forms.Textarea(attrs={"rows": 4, "cols": 80}),
        max_length=REASON_MAX_LENGTH,
        help_text="Queda en el historial y se envía por correo al comprador.",
    )


class ReadOnlyAdminMixin:
    actions = None

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


def _ask_reason_or_apply(modeladmin, request, queryset, *, action, title, intro, submit, apply):
    """Muestra el formulario de motivo; al enviarlo aplica `apply(obj, reason)` a cada objeto y
    reporta éxitos y errores de dominio. Devuelve None para volver al listado."""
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
    return TemplateResponse(request, "admin/penalties/reason_form.html", context)


class ResolveActionsMixin:
    def has_resolve_permission(self, request) -> bool:
        opts = self.model._meta
        return request.user.has_perm(f"{opts.app_label}.change_{opts.model_name}")


@admin.register(UserPenaltyStrike)
class UserPenaltyStrikeAdmin(ResolveActionsMixin, ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = STRIKE_ADMIN_FIELDS
    readonly_fields = STRIKE_ADMIN_FIELDS
    list_display = ("id", "user", "reservation", "created_at", "consumed_at", "voided_at")
    list_filter = ("reason",)
    list_select_related = ("user", "reservation")
    search_fields = ("user__email", "reservation__public_code")
    ordering = ("-created_at",)
    actions = ("void_strikes",)

    @admin.action(description="Anular strikes seleccionados…", permissions=["resolve"])
    def void_strikes(self, request, queryset):
        return _ask_reason_or_apply(
            self,
            request,
            queryset,
            action="void_strikes",
            title="Anular strikes",
            intro="Se anularán estos strikes; si su suspensión sigue vigente, se levantará.",
            submit="Anular",
            apply=lambda strike, reason: services.void_strike(
                strike.pk, admin_user=request.user, void_reason=reason
            ),
        )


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
class NoShowDisputeAdmin(ResolveActionsMixin, ReadOnlyAdminMixin, admin.ModelAdmin):
    fields = DISPUTE_ADMIN_FIELDS
    readonly_fields = DISPUTE_ADMIN_FIELDS
    list_display = ("id", "strike", "status", "created_at", "resolved_at")
    list_filter = ("status",)
    list_select_related = ("strike", "strike__user")
    search_fields = ("strike__user__email", "strike__reservation__public_code")
    ordering = ("-created_at",)
    actions = ("approve_disputes", "reject_disputes")

    def _resolve(self, request, queryset, decision: str, *, action: str, title: str, submit: str):
        return _ask_reason_or_apply(
            self,
            request,
            queryset,
            action=action,
            title=title,
            intro="Solo cambiarán las disputas abiertas. La nota se envía al comprador.",
            submit=submit,
            apply=lambda dispute, note: services.resolve_noshow_dispute(
                dispute.pk, admin_user=request.user, decision=decision, resolution_note=note
            ),
        )

    @admin.action(description="Aprobar disputas (anula el strike)…", permissions=["resolve"])
    def approve_disputes(self, request, queryset):
        return self._resolve(
            request,
            queryset,
            DisputeStatus.APPROVED,
            action="approve_disputes",
            title="Aprobar disputas",
            submit="Aprobar",
        )

    @admin.action(description="Rechazar disputas…", permissions=["resolve"])
    def reject_disputes(self, request, queryset):
        return self._resolve(
            request,
            queryset,
            DisputeStatus.REJECTED,
            action="reject_disputes",
            title="Rechazar disputas",
            submit="Rechazar",
        )
