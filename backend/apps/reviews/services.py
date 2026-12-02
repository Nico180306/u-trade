"""Casos de uso de reseñas verificadas. Única capa de reviews que muta estado (Regla 1).

Jerarquía de locks (extiende la global documentada en apps/reservations/services.py)
===================================================================================
::

    User (id asc) → SellerProfile → ScheduledSale → Reservation → SaleItem
                    SellerProfile → Review → Report

- create_review:   User(comprador, FOR UPDATE) → SellerProfile(FOR UPDATE) → [INSERT Review:
                   KEY SHARE implícito sobre Reservation] → UPDATE del perfil ya bloqueado →
                   AuditLog(actor=comprador, ya bloqueado).
- moderate_review: User(admin, FOR KEY SHARE) → SellerProfile(FOR UPDATE) → Review(FOR UPDATE).

Por qué no rompe el orden con los servicios existentes que tocan SellerProfile:

- release_reservation_by_seller: User(vendedor, KEY SHARE) → SellerProfile → ScheduledSale →
  Reservation. Toma User antes que SellerProfile, como nosotros, y SellerProfile antes que
  Reservation, igual que el KEY SHARE implícito que toma el INSERT de Review. El User que bloquea
  es el vendedor; create_review bloquea al comprador, y comprador == vendedor está prohibido
  (CANNOT_REVIEW_OWN_SALE), así que ni siquiera compiten en el nivel User.
- sales.services.publish_sale: User(vendedor, FOR UPDATE) → SellerProfile → ScheduledSale.
- accounts.services.anonymize_user_account: User(FOR UPDATE) → SellerProfile propio → ventas →
  reservas.
- sellers.services.update_seller_profile: solo SellerProfile (hoja para él, sin INSERT con FK a
  User).

Ninguno de ellos bloquea Review ni Report, y estos servicios nunca esperan un nivel superior tras
tomar uno inferior, así que no se forma ningún ciclo.

Por qué cada lock:
- User(comprador) FOR UPDATE: es el primer nivel de la jerarquía uniforme y responde a la regla
  de FK implícitos: los INSERT de Review(buyer) y AuditLog(actor) toman FOR KEY SHARE sobre ese
  User; tomarlo DESPUÉS de SellerProfile sería adquirir un lock de nivel User tras uno inferior
  (el ciclo que documentan los tests g/h de reservations/test_concurrency.py). Bloquearlo primero,
  en FOR UPDATE como create_reservation / cancel_reservation_by_buyer, mantiene el mismo patrón
  en todas las operaciones del comprador y serializa sus reseñas entre sí.
  Nota verificada: para la regla del cooldown (que es por vendedor) basta el lock de
  SellerProfile; quitar solo este lock no hace fallar ningún test de concurrencia (experimento M3
  de la fase 2). Se mantiene por la regla de KEY SHARE y la jerarquía, no por el cooldown.
- SellerProfile FOR UPDATE: serializa el recálculo de avg_rating / reviews_count entre compradores
  distintos y frente a la moderación. Sin él, dos transacciones calculan el agregado sin ver la
  reseña no confirmada de la otra y la última en escribir pisa el valor correcto.
- Admin FOR KEY SHARE (no FOR UPDATE): las filas que inserta/actualiza la moderación referencian
  al admin (hidden_by, AuditLog.actor). KEY SHARE es compatible con los KEY SHARE tardíos de los
  servicios de sales si el admin además es vendedor (mismo criterio que penalties.void_strike).

Las ocultas no cuentan en avg_rating / reviews_count, pero sí cuentan para el cooldown.
Sin correos: el blueprint no contempla notificaciones de reseñas.
"""

import uuid
from decimal import ROUND_HALF_UP, Decimal

from django.db import IntegrityError, transaction
from django.db.models import Count, Sum
from django.utils import timezone
from rest_framework import status

from apps.accounts.models import User
from apps.core.exceptions import DomainError
from apps.core.services import record_audit
from apps.reservations.models import Reservation
from apps.reservations.services import lock_user_key_share
from apps.reviews import selectors
from apps.reviews.models import (
    COMMENT_MAX_LENGTH,
    HIDE_REASON_MAX_LENGTH,
    RATING_MAX,
    RATING_MIN,
    Review,
)
from apps.reviews.selectors import ReviewIneligibilityReason
from apps.sellers.models import SellerProfile

_RATING_QUANTUM = Decimal("0.01")
# UNIQUE inline del OneToOne: PostgreSQL lo nombra <tabla>_<columna>_key.
_ONE_REVIEW_PER_RESERVATION_CONSTRAINT = "reviews_review_reservation_id_key"


# --- Errores y validación --------------------------------------------------------------------


def _validation_error(field: str, message: str) -> DomainError:
    return DomainError(
        "VALIDATION_ERROR", "Los datos enviados no son válidos.", details={field: [message]}
    )


def _not_found(what: str = "Reserva no encontrada.") -> DomainError:
    return DomainError("NOT_FOUND", what, status_code=status.HTTP_404_NOT_FOUND)


def _already_reviewed() -> DomainError:
    return DomainError(
        "REVIEW_ALREADY_EXISTS",
        "Ya calificaste este pedido.",
        status_code=status.HTTP_409_CONFLICT,
    )


def _as_uuid(value, field: str) -> uuid.UUID:
    try:
        return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        raise _validation_error(field, "Debe ser un UUID válido.") from None


def _clean_rating(value) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise _validation_error("rating", "Debe ser un número entero.")
    if not RATING_MIN <= value <= RATING_MAX:
        raise _validation_error("rating", f"Debe estar entre {RATING_MIN} y {RATING_MAX}.")
    return value


def _clean_comment(value) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if len(text) > COMMENT_MAX_LENGTH:
        raise _validation_error("comment", f"Máximo {COMMENT_MAX_LENGTH} caracteres.")
    return text


def _clean_moderation_reason(value) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        raise DomainError(
            "MODERATION_REASON_REQUIRED",
            "Indica el motivo de la moderación.",
            details={"reason": ["Obligatorio."]},
        )
    if len(text) > HIDE_REASON_MAX_LENGTH:
        raise _validation_error("reason", f"Máximo {HIDE_REASON_MAX_LENGTH} caracteres.")
    return text


def _require_staff(admin_user: User) -> None:
    if not (admin_user and admin_user.is_active and admin_user.is_staff):
        raise DomainError(
            "PERMISSION_DENIED",
            "Solo un administrador puede moderar reseñas.",
            status_code=status.HTTP_403_FORBIDDEN,
        )


# --- Reputación del vendedor (único punto de recálculo) --------------------------------------


def _visible_rating_stats(seller_id: uuid.UUID) -> tuple[int, int]:
    """(suma, cantidad) de ratings de reseñas NO ocultas del vendedor."""
    stats = Review.objects.filter(seller_id=seller_id, hidden_at__isnull=True).aggregate(
        total=Sum("rating"), count=Count("id")
    )
    return stats["total"] or 0, stats["count"]


def recalculate_seller_rating(locked_profile: SellerProfile) -> SellerProfile:
    """Recalcula avg_rating (Decimal 3,2, ROUND_HALF_UP) y reviews_count sin las ocultas.

    Exige el SellerProfile bloqueado FOR UPDATE por el llamador: el agregado se lee después de
    obtener el lock, así que ve todas las reseñas confirmadas por transacciones anteriores.
    Lo usan create_review y moderate_review (y, vía moderate_review, resolve_report).
    """
    total, count = _visible_rating_stats(locked_profile.pk)
    average = (
        (Decimal(total) / Decimal(count)).quantize(_RATING_QUANTUM, rounding=ROUND_HALF_UP)
        if count
        else Decimal("0.00")
    )
    locked_profile.avg_rating = average
    locked_profile.reviews_count = count
    locked_profile.save(update_fields=["avg_rating", "reviews_count", "updated_at"])
    return locked_profile


# --- Crear reseña ----------------------------------------------------------------------------


def _violated_constraint(exc: IntegrityError) -> str | None:
    diag = getattr(exc.__cause__, "diag", None)
    return getattr(diag, "constraint_name", None)


def _insert_review(**fields) -> Review:
    """INSERT en un savepoint: si otra transacción ya reseñó la reserva, el OneToOne lo rechaza
    sin abortar la transacción externa y se traduce a REVIEW_ALREADY_EXISTS."""
    try:
        with transaction.atomic():
            return Review.objects.create(**fields)
    except IntegrityError as exc:
        if _violated_constraint(exc) == _ONE_REVIEW_PER_RESERVATION_CONSTRAINT:
            raise _already_reviewed() from exc
        raise


def create_review(buyer: User, reservation_id, *, rating, comment="") -> Review:
    """Reseña verificada del comprador dueño sobre una reserva DELIVERED.

    Guardias, en este orden: reserva propia (si no, 404) → no ser el vendedor (403) → DELIVERED
    (409 RESERVATION_NOT_DELIVERED) → 1 por reserva (409 REVIEW_ALREADY_EXISTS) → cooldown de
    REVIEW_SELLER_COOLDOWN_DAYS por par (comprador, vendedor), ocultas incluidas
    (409 SELLER_COOLDOWN_30D con details.cooldown_until).
    """
    reservation_uuid = _as_uuid(reservation_id, "reservation_id")
    rating = _clean_rating(rating)
    comment = _clean_comment(comment)

    # Lectura previa SIN lock para conocer el vendedor (con filtro de propiedad: 404 si no es tuya).
    seller_id = (
        Reservation.objects.filter(pk=reservation_uuid, buyer=buyer)
        .values_list("sale__seller_id", flat=True)
        .first()
    )
    if seller_id is None:
        raise _not_found()

    with transaction.atomic():
        locked_buyer = User.objects.select_for_update().get(pk=buyer.pk)
        profile = SellerProfile.objects.select_for_update().get(pk=seller_id)
        # Re-lectura bajo los locks (el estado DELIVERED es terminal; la reseña existente y el
        # cooldown se deciden aquí, serializados por el lock del comprador).
        reservation = Reservation.objects.get(pk=reservation_uuid, buyer=locked_buyer)
        now = timezone.now()

        if profile.user_id == locked_buyer.pk:
            raise DomainError(
                "CANNOT_REVIEW_OWN_SALE",
                "No puedes calificar tu propio emprendimiento.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        last_review_at = selectors.last_review_at(locked_buyer.pk, profile.pk)
        reason = selectors.review_ineligibility_reason(
            status=reservation.status,
            has_review=Review.objects.filter(reservation=reservation).exists(),
            last_seller_review_at=last_review_at,
            now=now,
        )
        if reason == ReviewIneligibilityReason.NOT_DELIVERED:
            raise DomainError(
                "RESERVATION_NOT_DELIVERED",
                "Solo puedes calificar pedidos entregados.",
                status_code=status.HTTP_409_CONFLICT,
                details={"status": reservation.status},
            )
        if reason == ReviewIneligibilityReason.ALREADY_REVIEWED:
            raise _already_reviewed()
        if reason == ReviewIneligibilityReason.SELLER_COOLDOWN_30D:
            cooldown_until = selectors.cooldown_ends_at(last_review_at)
            raise DomainError(
                "SELLER_COOLDOWN_30D",
                "Ya calificaste a este emprendimiento en los últimos 30 días.",
                status_code=status.HTTP_409_CONFLICT,
                details={"cooldown_until": cooldown_until.isoformat()},
            )

        review = _insert_review(
            reservation=reservation,
            seller=profile,
            buyer=locked_buyer,
            rating=rating,
            comment=comment,
        )
        recalculate_seller_rating(profile)
        record_audit(
            actor=locked_buyer,
            action="REVIEW_CREATED",
            entity_type="Review",
            entity_id=review.id,
            metadata={
                "reservation_id": str(reservation.id),
                "seller_id": str(profile.id),
                "rating": rating,
            },
        )
    return review


# --- Moderación (Django Admin) ---------------------------------------------------------------


def moderate_review(review_id, *, admin_user: User, hidden: bool, reason) -> Review:
    """Oculta (hidden=True) o restaura (hidden=False) una reseña y recalcula la reputación.

    El motivo es obligatorio en ambos casos: al ocultar se guarda en `hide_reason` (y se muestra
    en Admin); al restaurar se limpian los campos de moderación y el motivo queda en AuditLog.
    Se puede invocar dentro de una transacción externa (resolve_report) respetando el orden de
    locks: admin → SellerProfile → Review.
    """
    _require_staff(admin_user)
    review_uuid = _as_uuid(review_id, "review_id")
    reason = _clean_moderation_reason(reason)

    seller_id = Review.objects.filter(pk=review_uuid).values_list("seller_id", flat=True).first()
    if seller_id is None:
        raise _not_found("Reseña no encontrada.")

    with transaction.atomic():
        lock_user_key_share(admin_user.pk)
        profile = SellerProfile.objects.select_for_update().get(pk=seller_id)
        review = Review.objects.select_for_update().get(pk=review_uuid)

        if hidden:
            if review.hidden_at is not None:
                raise DomainError(
                    "REVIEW_ALREADY_HIDDEN",
                    "La reseña ya está oculta.",
                    status_code=status.HTTP_409_CONFLICT,
                )
            review.hidden_at = timezone.now()
            review.hidden_by = admin_user
            review.hide_reason = reason
        else:
            if review.hidden_at is None:
                raise DomainError(
                    "REVIEW_NOT_HIDDEN",
                    "La reseña no está oculta.",
                    status_code=status.HTTP_409_CONFLICT,
                )
            review.hidden_at = None
            review.hidden_by = None
            review.hide_reason = ""
        review.save(update_fields=["hidden_at", "hidden_by", "hide_reason", "updated_at"])

        recalculate_seller_rating(profile)
        record_audit(
            actor=admin_user,
            action="REVIEW_HIDDEN" if hidden else "REVIEW_RESTORED",
            entity_type="Review",
            entity_id=review.id,
            metadata={"seller_id": str(profile.id), "reason": reason},
        )
    return review
