"""Casos de uso de reportes. Única capa de reports que muta estado (Regla 1).

Locks (extiende la jerarquía global documentada en apps/reservations/services.py y en
apps/reviews/services.py)::

    User (id asc) → SellerProfile → Review → Report

- create_report: User(reportante, FOR KEY SHARE) → INSERT Report en un savepoint. KEY SHARE es el
  mismo lock que tomaría el INSERT por su FK a User (y el de AuditLog.actor), tomado como primer
  paso. No se serializa a los reportantes entre sí: el duplicado OPEN lo resuelve el UNIQUE
  parcial `unique_open_report_per_reporter_target` (la segunda transacción espera en el índice a
  que la primera confirme y recibe IntegrityError → 409). No hay `exists()` previo: tendría una
  ventana de carrera.
- resolve_report: User(admin, FOR KEY SHARE) → [si REVIEW + ocultar: SellerProfile → Review vía
  reviews.services.moderate_review, en la misma transacción] → Report(FOR UPDATE).

Sin correos: el blueprint no contempla notificaciones de reportes.
"""

import uuid

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status as http_status

from apps.accounts.models import User
from apps.core.exceptions import DomainError
from apps.core.services import record_audit
from apps.reports import selectors
from apps.reports.models import (
    REASON_MAX_LENGTH,
    RESOLUTION_NOTE_MAX_LENGTH,
    Report,
    ReportCategory,
    ReportStatus,
    ReportTargetType,
)
from apps.reservations.services import lock_user_key_share
from apps.reviews import services as review_services

_UNIQUE_OPEN_CONSTRAINT = "unique_open_report_per_reporter_target"
_CLOSED_STATUSES = (ReportStatus.RESOLVED, ReportStatus.DISMISSED)


def _validation_error(field: str, message: str) -> DomainError:
    return DomainError(
        "VALIDATION_ERROR", "Los datos enviados no son válidos.", details={field: [message]}
    )


def _not_found(what: str) -> DomainError:
    return DomainError("NOT_FOUND", what, status_code=http_status.HTTP_404_NOT_FOUND)


def _as_uuid(value, field: str) -> uuid.UUID:
    try:
        return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        raise _validation_error(field, "Debe ser un UUID válido.") from None


def _choice(value, choices, field: str) -> str:
    if value not in choices.values:
        raise _validation_error(field, "Opción no válida.")
    return value


def _clean_text(value, *, field: str, max_length: int, required_code: str | None = None) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        if required_code:
            raise DomainError(
                required_code, "Este campo es obligatorio.", details={field: ["Obligatorio."]}
            )
        raise _validation_error(field, "Este campo es obligatorio.")
    if len(text) > max_length:
        raise _validation_error(field, f"Máximo {max_length} caracteres.")
    return text


def _violated_constraint(exc: IntegrityError) -> str | None:
    diag = getattr(exc.__cause__, "diag", None)
    return getattr(diag, "constraint_name", None)


def _require_staff(admin_user: User) -> None:
    if not (admin_user and admin_user.is_active and admin_user.is_staff):
        raise DomainError(
            "PERMISSION_DENIED",
            "Solo un administrador puede resolver reportes.",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )


# --- Crear reporte ---------------------------------------------------------------------------


def _insert_report(**fields) -> Report:
    try:
        with transaction.atomic():
            return Report.objects.create(**fields)
    except IntegrityError as exc:
        if _violated_constraint(exc) == _UNIQUE_OPEN_CONSTRAINT:
            raise DomainError(
                "REPORT_ALREADY_EXISTS",
                "Ya tienes un reporte abierto sobre este elemento.",
                status_code=http_status.HTTP_409_CONFLICT,
            ) from exc
        raise


def create_report(reporter: User, *, target_type, target_id, category, reason) -> Report:
    """Reporte de un usuario autenticado sobre un emprendimiento, una venta o una reseña.

    404 NOT_FOUND si el objetivo no existe o no es visible públicamente; 403
    CANNOT_REPORT_OWN_TARGET si es propio (su emprendimiento, su venta o su reseña); 409
    REPORT_ALREADY_EXISTS si ya tiene un reporte OPEN sobre el mismo objetivo.
    """
    target_type = _choice(target_type, ReportTargetType, "target_type")
    target_uuid = _as_uuid(target_id, "target_id")
    category = _choice(category, ReportCategory, "category")
    reason = _clean_text(reason, field="reason", max_length=REASON_MAX_LENGTH)

    with transaction.atomic():
        lock_user_key_share(reporter.pk)
        owner_id = selectors.visible_target_owner_id(target_type, target_uuid)
        if owner_id is None:
            raise _not_found("El elemento reportado no existe.")
        if owner_id == reporter.pk:
            raise DomainError(
                "CANNOT_REPORT_OWN_TARGET",
                "No puedes reportar tu propio contenido.",
                status_code=http_status.HTTP_403_FORBIDDEN,
            )
        report = _insert_report(
            reporter=reporter,
            target_type=target_type,
            target_id=target_uuid,
            category=category,
            reason=reason,
        )
        record_audit(
            actor=reporter,
            action="REPORT_CREATED",
            entity_type="Report",
            entity_id=report.id,
            metadata={
                "target_type": target_type,
                "target_id": str(target_uuid),
                "category": category,
            },
        )
    return report


# --- Resolver reporte (Django Admin) ---------------------------------------------------------


def resolve_report(
    report_id, *, admin_user: User, status: str, resolution_note, hide_review: bool = False
) -> Report:
    """OPEN → RESOLVED / DISMISSED con nota obligatoria.

    `hide_review=True` solo con RESOLVED sobre un reporte de REVIEW: oculta la reseña (con la
    nota como motivo) y recalcula la reputación del vendedor en la misma transacción. Si la
    reseña ya estaba oculta (otro reporte o moderación previa), el reporte se resuelve igual.
    """
    _require_staff(admin_user)
    report_uuid = _as_uuid(report_id, "report_id")
    if status not in _CLOSED_STATUSES:
        raise _validation_error("status", "Debe ser RESOLVED o DISMISSED.")
    note = _clean_text(
        resolution_note,
        field="resolution_note",
        max_length=RESOLUTION_NOTE_MAX_LENGTH,
        required_code="RESOLUTION_NOTE_REQUIRED",
    )

    snapshot = Report.objects.filter(pk=report_uuid).only("target_type", "target_id").first()
    if snapshot is None:
        raise _not_found("Reporte no encontrado.")
    if hide_review:
        if snapshot.target_type != ReportTargetType.REVIEW:
            msg = "Solo se puede ocultar contenido en reportes de tipo Reseña."
            raise DomainError("VALIDATION_ERROR", msg, details={"hide_review": [msg]})
        if status != ReportStatus.RESOLVED:
            msg = "Solo se puede ocultar la reseña al marcar el reporte como resuelto."
            raise DomainError("VALIDATION_ERROR", msg, details={"hide_review": [msg]})

    with transaction.atomic():
        lock_user_key_share(admin_user.pk)
        review_hidden = False
        if hide_review:
            try:
                review_services.moderate_review(
                    snapshot.target_id, admin_user=admin_user, hidden=True, reason=note
                )
                review_hidden = True
            except DomainError as exc:
                if exc.code != "REVIEW_ALREADY_HIDDEN":
                    raise
        report = Report.objects.select_for_update().get(pk=report_uuid)
        if report.status != ReportStatus.OPEN:
            raise DomainError(
                "REPORT_NOT_OPEN",
                "El reporte ya fue resuelto.",
                status_code=http_status.HTTP_409_CONFLICT,
                details={"status": report.status},
            )
        report.status = status
        report.resolved_at = timezone.now()
        report.resolved_by = admin_user
        report.resolution_note = note
        report.save(
            update_fields=["status", "resolved_at", "resolved_by", "resolution_note", "updated_at"]
        )
        record_audit(
            actor=admin_user,
            action=f"REPORT_{status}",
            entity_type="Report",
            entity_id=report.id,
            metadata={
                "target_type": report.target_type,
                "target_id": str(report.target_id),
                "review_hidden": review_hidden,
            },
        )
    return report
