"""Casos de uso de ventas programadas. Única capa de sales que muta estado (también para las
acciones del Django Admin).

Convenciones: toda mutación corre en transaction.atomic(); las filas se bloquean con
select_for_update(); la propiedad se valida filtrando por el SellerProfile dueño (si no es suyo,
NOT_FOUND 404 para no revelar que existe); cada cambio relevante escribe AuditLog sin datos
personales.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from django.db import transaction
from django.db.models import F, Max
from django.utils import timezone
from rest_framework import status

from apps.accounts.models import User
from apps.core.exceptions import DomainError
from apps.core.services import record_audit
from apps.sales.media import validate_cloudinary_asset
from apps.sales.models import PaymentMethod, SaleItem, SalePhase, SaleStatus, ScheduledSale
from apps.sales.selectors import (
    sale_item_has_any_reservation,
    sale_item_has_reservations,
    sale_phase,
)
from apps.sellers.models import SellerProfile

SALE_EDITABLE_FIELDS = (
    "title",
    "description",
    "location_text",
    "starts_at",
    "ends_at",
    "accepted_payment_methods",
)
ITEM_EDITABLE_FIELDS = (
    "name",
    "description",
    "unit_price",
    "image_url",
    "image_public_id",
    "initial_stock",
    "max_per_buyer",
    "display_order",
    "is_active",
)
_STOCK_FIELDS = ("initial_stock", "available_stock")
_FINISHED_PHASES = (SalePhase.RECONCILING, SalePhase.CLOSED)
_ADJUSTABLE_PHASES = (SalePhase.UPCOMING, SalePhase.ACTIVE)


# --- Errores y guardias ----------------------------------------------------------------------


def _not_found() -> DomainError:
    return DomainError("NOT_FOUND", "Venta no encontrada.", status_code=status.HTTP_404_NOT_FOUND)


def _item_not_found() -> DomainError:
    return DomainError(
        "NOT_FOUND", "Producto no encontrado.", status_code=status.HTTP_404_NOT_FOUND
    )


def _phase_invalid(message: str, sale: ScheduledSale, now: datetime | None = None) -> DomainError:
    return DomainError(
        "SALE_PHASE_INVALID",
        message,
        status_code=status.HTTP_409_CONFLICT,
        details={"status": sale.status, "phase": sale_phase(sale, now)},
    )


def _invalid_schedule(message: str) -> DomainError:
    return DomainError("SALE_INVALID_SCHEDULE", message, status_code=status.HTTP_400_BAD_REQUEST)


def _requires_items() -> DomainError:
    return DomainError(
        "SALE_REQUIRES_ITEMS",
        "Una venta publicada necesita al menos un producto activo.",
        status_code=status.HTTP_409_CONFLICT,
    )


def _lock_sale(sale_id: uuid.UUID, seller_profile=None) -> ScheduledSale:
    """Bloquea la venta (FOR UPDATE). Con `seller_profile` exige que sea su dueño."""
    queryset = ScheduledSale.objects.select_for_update()
    if seller_profile is not None:
        queryset = queryset.filter(seller=seller_profile)
    sale = queryset.filter(pk=sale_id).first()
    if sale is None:
        raise _not_found()
    return sale


def _lock_item(sale: ScheduledSale, item_id: uuid.UUID) -> SaleItem:
    item = SaleItem.objects.select_for_update().filter(pk=item_id, sale=sale).first()
    if item is None:
        raise _item_not_found()
    return item


def _assert_sale_editable(sale: ScheduledSale, now: datetime | None = None) -> None:
    """Una venta se puede editar si es borrador o si está publicada y aún no terminó."""
    if sale.status == SaleStatus.CANCELLED:
        raise _phase_invalid("Una venta cancelada no se puede modificar.", sale, now)
    if sale_phase(sale, now) in _FINISHED_PHASES:
        raise _phase_invalid("La venta ya terminó y no se puede modificar.", sale, now)


def _validate_payment_methods(methods) -> list[str]:
    if not isinstance(methods, (list, tuple)) or not methods:
        raise DomainError(
            "VALIDATION_ERROR",
            "Indica al menos un método de pago.",
            details={"accepted_payment_methods": ["Indica al menos un método de pago."]},
        )
    valid = set(PaymentMethod.values)
    invalid = [method for method in methods if method not in valid]
    if invalid:
        raise DomainError(
            "VALIDATION_ERROR",
            "Hay métodos de pago no válidos.",
            details={"accepted_payment_methods": [f"No válido: {m}" for m in invalid]},
        )
    if len(set(methods)) != len(methods):
        raise DomainError(
            "VALIDATION_ERROR",
            "Los métodos de pago no pueden repetirse.",
            details={"accepted_payment_methods": ["Hay métodos repetidos."]},
        )
    return list(methods)


def _validate_schedule(starts_at: datetime, ends_at: datetime) -> None:
    if ends_at <= starts_at:
        raise _invalid_schedule("La venta debe terminar después de empezar.")


def _active_items_count(sale: ScheduledSale) -> int:
    return SaleItem.objects.filter(sale=sale, is_active=True).count()


# --- Ventas ----------------------------------------------------------------------------------


def create_sale(
    seller_profile,
    *,
    title: str,
    location_text: str,
    starts_at: datetime,
    ends_at: datetime,
    accepted_payment_methods,
    description: str = "",
) -> ScheduledSale:
    """Crea una venta en DRAFT para el vendedor."""
    methods = _validate_payment_methods(accepted_payment_methods)
    _validate_schedule(starts_at, ends_at)
    with transaction.atomic():
        sale = ScheduledSale.objects.create(
            seller=seller_profile,
            title=title,
            description=description,
            location_text=location_text,
            starts_at=starts_at,
            ends_at=ends_at,
            accepted_payment_methods=methods,
            status=SaleStatus.DRAFT,
        )
        record_audit(
            actor=seller_profile.user,
            action="SALE_CREATED",
            entity_type="ScheduledSale",
            entity_id=sale.id,
        )
    return sale


def update_sale(seller_profile, sale_id: uuid.UUID, **changes) -> ScheduledSale:
    """Edita los datos de la venta. No se puede si está cancelada o ya terminó."""
    with transaction.atomic():
        sale = _lock_sale(sale_id, seller_profile)
        _assert_sale_editable(sale)

        update_fields = [field for field in SALE_EDITABLE_FIELDS if field in changes]
        for field in update_fields:
            value = changes[field]
            if field == "accepted_payment_methods":
                value = _validate_payment_methods(value)
            setattr(sale, field, value)
        _validate_schedule(sale.starts_at, sale.ends_at)
        if update_fields:
            sale.save(update_fields=[*update_fields, "updated_at"])
            record_audit(
                actor=seller_profile.user,
                action="SALE_UPDATED",
                entity_type="ScheduledSale",
                entity_id=sale.id,
                metadata={"fields": update_fields},
            )
            if sale.status == SaleStatus.PUBLISHED and sale_phase(sale) == SalePhase.ACTIVE:
                from apps.notifications.services import schedule_sale_active_push

                schedule_sale_active_push(sale.id)
    return sale


def publish_sale(seller_profile, sale_id: uuid.UUID) -> ScheduledSale:
    """Pasa DRAFT -> PUBLISHED si tiene productos activos y un horario futuro válido.

    Bloquea en el mismo orden que accounts.services.anonymize_user_account (User, después
    SellerProfile, después ScheduledSale; Regla 4). Así, si la cuenta se elimina al mismo tiempo,
    una de las dos operaciones espera a la otra y nunca queda una venta PUBLISHED de un perfil
    ya desactivado.
    """
    with transaction.atomic():
        User.objects.select_for_update().get(pk=seller_profile.user_id)
        profile = SellerProfile.objects.select_for_update().filter(pk=seller_profile.pk).first()
        if profile is None or not profile.is_active:
            raise DomainError(
                "NOT_A_SELLER",
                "Necesitas un perfil de vendedor activo.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        sale = _lock_sale(sale_id, profile)
        if sale.status != SaleStatus.DRAFT:
            raise _phase_invalid("Solo un borrador se puede publicar.", sale)
        if _active_items_count(sale) < 1:
            raise _requires_items()
        _validate_schedule(sale.starts_at, sale.ends_at)
        if sale.ends_at <= timezone.now():
            raise _invalid_schedule("La venta debe terminar en el futuro para publicarse.")

        sale.status = SaleStatus.PUBLISHED
        sale.save(update_fields=["status", "updated_at"])
        record_audit(
            actor=seller_profile.user,
            action="SALE_PUBLISHED",
            entity_type="ScheduledSale",
            entity_id=sale.id,
        )
        if sale_phase(sale) == SalePhase.ACTIVE:
            from apps.notifications.services import schedule_sale_active_push

            schedule_sale_active_push(sale.id)
    return sale


def cancel_sale(sale_id: uuid.UUID, *, actor, seller_profile=None) -> ScheduledSale:
    """Cancela un DRAFT, o un PUBLISHED que aún no empezó o está activo.

    `seller_profile` se envía cuando cancela el vendedor (valida propiedad); el Django Admin
    cancela sin él, con el administrador como `actor`.

    Cancela también las reservas CONFIRMED de la venta (CANCELLED_BY_SELLER, motivo
    SALE_CANCELLED, stock restaurado, 0 strikes, correo a cada comprador tras el commit).
    Orden de locks (jerarquía de reservations.services): User del actor (FOR KEY SHARE, porque
    los AuditLog lo referencian) → ScheduledSale → Reservations asc → SaleItems asc.
    """
    # Import diferido: reservations depende de sales, no al revés a nivel de módulo.
    from apps.reservations.services import (
        cancel_reservations_for_cancelled_sale,
        lock_user_key_share,
    )

    with transaction.atomic():
        lock_user_key_share(actor.pk)
        sale = _lock_sale(sale_id, seller_profile)
        if sale.status == SaleStatus.CANCELLED:
            raise _phase_invalid("La venta ya está cancelada.", sale)
        if sale.status == SaleStatus.PUBLISHED and sale_phase(sale) in _FINISHED_PHASES:
            raise _phase_invalid("La venta ya terminó y no se puede cancelar.", sale)

        previous_status = sale.status
        sale.status = SaleStatus.CANCELLED
        sale.save(update_fields=["status", "updated_at"])
        cancel_reservations_for_cancelled_sale(sale, actor=actor)
        record_audit(
            actor=actor,
            action="SALE_CANCELLED",
            entity_type="ScheduledSale",
            entity_id=sale.id,
            metadata={"previous_status": previous_status},
        )
    return sale


def duplicate_sale(seller_profile, sale_id: uuid.UUID) -> ScheduledSale:
    """Clona la venta y sus productos activos en un nuevo borrador (stock reiniciado)."""
    with transaction.atomic():
        original = _lock_sale(sale_id, seller_profile)
        clone = ScheduledSale.objects.create(
            seller=seller_profile,
            cloned_from=original,
            title=original.title,
            description=original.description,
            location_text=original.location_text,
            starts_at=original.starts_at,
            ends_at=original.ends_at,
            accepted_payment_methods=list(original.accepted_payment_methods),
            status=SaleStatus.DRAFT,
        )
        items = SaleItem.objects.filter(sale=original, is_active=True).order_by(
            "display_order", "created_at", "id"
        )
        SaleItem.objects.bulk_create(
            [
                SaleItem(
                    sale=clone,
                    name=item.name,
                    description=item.description,
                    unit_price=item.unit_price,
                    image_url=item.image_url,
                    image_public_id=item.image_public_id,
                    initial_stock=item.initial_stock,
                    available_stock=item.initial_stock,
                    max_per_buyer=item.max_per_buyer,
                    display_order=item.display_order,
                    is_active=True,
                )
                for item in items
            ]
        )
        record_audit(
            actor=seller_profile.user,
            action="SALE_DUPLICATED",
            entity_type="ScheduledSale",
            entity_id=clone.id,
            metadata={"cloned_from": str(original.id)},
        )
    return clone


# --- Productos -------------------------------------------------------------------------------


def create_sale_item(
    seller_profile,
    sale_id: uuid.UUID,
    *,
    name: str,
    unit_price: Decimal,
    initial_stock: int,
    description: str = "",
    image_url: str = "",
    image_public_id: str = "",
    max_per_buyer: int = 5,
    display_order: int | None = None,
    is_active: bool = True,
) -> SaleItem:
    """Agrega un producto. available_stock arranca igual a initial_stock."""
    validate_cloudinary_asset(image_url, image_public_id)
    with transaction.atomic():
        sale = _lock_sale(sale_id, seller_profile)
        _assert_sale_editable(sale)
        if display_order is None:
            last = SaleItem.objects.filter(sale=sale).aggregate(last=Max("display_order"))["last"]
            display_order = 0 if last is None else last + 1
        item = SaleItem.objects.create(
            sale=sale,
            name=name,
            description=description,
            unit_price=unit_price,
            image_url=image_url,
            image_public_id=image_public_id,
            initial_stock=initial_stock,
            available_stock=initial_stock,
            max_per_buyer=max_per_buyer,
            display_order=display_order,
            is_active=is_active,
        )
        record_audit(
            actor=seller_profile.user,
            action="SALE_ITEM_CREATED",
            entity_type="SaleItem",
            entity_id=item.id,
            metadata={"sale_id": str(sale.id)},
        )
    return item


def update_sale_item(seller_profile, sale_id: uuid.UUID, item_id: uuid.UUID, **changes) -> SaleItem:
    """Edita un producto.

    - Venta PUBLISHED: el stock solo cambia con adjust_sale_item_stock (STOCK_EDIT_REQUIRES_DELTA).
    - Con reservas no se puede cambiar el precio (ITEM_HAS_RESERVATIONS).
    - Una venta PUBLISHED no puede quedarse sin productos activos.
    """
    with transaction.atomic():
        sale = _lock_sale(sale_id, seller_profile)
        _assert_sale_editable(sale)
        item = _lock_item(sale, item_id)

        if sale.status == SaleStatus.PUBLISHED and any(f in changes for f in _STOCK_FIELDS):
            raise DomainError(
                "STOCK_EDIT_REQUIRES_DELTA",
                "En una venta publicada el stock se ajusta con una variación (delta).",
                status_code=status.HTTP_409_CONFLICT,
            )
        if (
            "unit_price" in changes
            and changes["unit_price"] != item.unit_price
            and sale_item_has_reservations(item)
        ):
            raise DomainError(
                "ITEM_HAS_RESERVATIONS",
                "No puedes cambiar el precio de un producto con reservas.",
                status_code=status.HTTP_409_CONFLICT,
            )
        if (
            sale.status == SaleStatus.PUBLISHED
            and changes.get("is_active") is False
            and item.is_active
            and _active_items_count(sale) <= 1
        ):
            raise _requires_items()

        update_fields = [field for field in ITEM_EDITABLE_FIELDS if field in changes]
        for field in update_fields:
            setattr(item, field, changes[field])
        if "image_url" in update_fields or "image_public_id" in update_fields:
            validate_cloudinary_asset(item.image_url, item.image_public_id)
        if "initial_stock" in update_fields:  # solo llega aquí en DRAFT
            item.available_stock = item.initial_stock
            update_fields.append("available_stock")
        if update_fields:
            item.save(update_fields=[*update_fields, "updated_at"])
            record_audit(
                actor=seller_profile.user,
                action="SALE_ITEM_UPDATED",
                entity_type="SaleItem",
                entity_id=item.id,
                metadata={"sale_id": str(sale.id), "fields": update_fields},
            )
    return item


def delete_sale_item(seller_profile, sale_id: uuid.UUID, item_id: uuid.UUID) -> None:
    """Borra un producto sin reservas; una venta PUBLISHED no puede quedar sin productos.

    Cualquier reserva (también cancelada) impide borrarlo (blueprint §4.2): las líneas de reserva
    lo referencian con PROTECT para conservar el historial.
    """
    with transaction.atomic():
        sale = _lock_sale(sale_id, seller_profile)
        _assert_sale_editable(sale)
        item = _lock_item(sale, item_id)

        if sale_item_has_any_reservation(item):
            raise DomainError(
                "ITEM_HAS_RESERVATIONS",
                "No puedes borrar un producto con reservas.",
                status_code=status.HTTP_409_CONFLICT,
            )
        if (
            sale.status == SaleStatus.PUBLISHED
            and item.is_active
            and _active_items_count(sale) <= 1
        ):
            raise _requires_items()

        item_pk = item.id
        item.delete()
        record_audit(
            actor=seller_profile.user,
            action="SALE_ITEM_DELETED",
            entity_type="SaleItem",
            entity_id=item_pk,
            metadata={"sale_id": str(sale.id)},
        )


def adjust_sale_item_stock(
    seller_profile, sale_id: uuid.UUID, item_id: uuid.UUID, delta: int
) -> SaleItem:
    """Suma o resta `delta` al stock de una venta PUBLISHED en fase UPCOMING o ACTIVE.

    Bloquea el SaleItem con FOR UPDATE y aplica ambos campos con F() en una sola sentencia, de
    modo que dos ajustes simultáneos se serializan y ninguno se pierde.
    """
    if not isinstance(delta, int) or isinstance(delta, bool) or delta == 0:
        raise DomainError(
            "INVALID_STOCK_ADJUSTMENT",
            "El ajuste debe ser un entero distinto de cero.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        item = (
            SaleItem.objects.select_for_update(of=("self",))
            .select_related("sale")
            .filter(pk=item_id, sale_id=sale_id, sale__seller=seller_profile)
            .first()
        )
        if item is None:
            raise _item_not_found()
        sale = item.sale
        if sale.status != SaleStatus.PUBLISHED or sale_phase(sale) not in _ADJUSTABLE_PHASES:
            raise _phase_invalid(
                "El stock solo se ajusta en ventas publicadas que no han terminado.", sale
            )
        if item.available_stock + delta < 0:
            raise DomainError(
                "INSUFFICIENT_STOCK",
                "No hay stock disponible suficiente para restar esa cantidad.",
                status_code=status.HTTP_409_CONFLICT,
                details={"available_stock": item.available_stock, "delta": delta},
            )
        if item.initial_stock + delta < 1:
            raise DomainError(
                "INVALID_STOCK_ADJUSTMENT",
                "El stock inicial no puede quedar por debajo de 1.",
                status_code=status.HTTP_400_BAD_REQUEST,
                details={"initial_stock": item.initial_stock, "delta": delta},
            )

        SaleItem.objects.filter(pk=item.pk).update(
            available_stock=F("available_stock") + delta,
            initial_stock=F("initial_stock") + delta,
            updated_at=timezone.now(),
        )
        item.refresh_from_db()
        record_audit(
            actor=seller_profile.user,
            action="SALE_ITEM_STOCK_ADJUSTED",
            entity_type="SaleItem",
            entity_id=item.id,
            metadata={
                "sale_id": str(sale.id),
                "delta": delta,
                "available_stock": item.available_stock,
                "initial_stock": item.initial_stock,
            },
        )
    return item
