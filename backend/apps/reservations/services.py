"""Casos de uso de reservas. Única capa de reservations que muta estado (Regla 1).

Jerarquía global de locks
=========================
Toda transacción que bloquee varias de estas filas lo hace SIEMPRE en este orden, y dentro de
un mismo nivel por `id` ascendente (Regla 4)::

    User (id asc) → SellerProfile → ScheduledSale (id asc)
                  → Reservation (id asc) → SaleItem (id asc)

Es el mismo orden que ya usan `sales.services.publish_sale` (User → SellerProfile →
ScheduledSale) y `accounts.services.anonymize_user_account`; `sales.services.
adjust_sale_item_stock` solo bloquea SaleItem (hoja).

Regla de locks implícitos de FK: los INSERT con FK toman KEY SHARE sobre la fila referenciada:
bloquea primero el User que vas a referenciar. En PostgreSQL ese FOR KEY SHARE choca con FOR
UPDATE, así que insertar un AuditLog(actor=user) teniendo ya bloqueada una venta o un perfil es
tomar un lock de nivel User DESPUÉS de uno inferior: con otra transacción que tenga ese User
FOR UPDATE y espere la venta/perfil, es un deadlock (lo prueban los tests g/h de
test_concurrency.py). Toda función de este módulo que inserte filas con FK a un User bloquea ese
User como primer paso:

- Comprador: FOR UPDATE (`User.objects.select_for_update()`). Serializa todas sus operaciones de
  reserva, igual que create_reservation.
- Vendedor en release: FOR KEY SHARE (`lock_user_key_share`), no FOR UPDATE. Los servicios de
  sales (update_sale, create/update/delete_sale_item, adjust_sale_item_stock, duplicate_sale,
  cancel_sale) bloquean la venta o el ítem y DESPUÉS insertan su AuditLog(actor=vendedor), es
  decir, toman KEY SHARE sobre el User tras un nivel inferior. Un FOR UPDATE sobre ese User en
  release cerraría un ciclo con ellos (test i); KEY SHARE es compatible con sus KEY SHARE y sigue
  chocando con los FOR UPDATE (publish_sale, anonymize), que también lo toman primero.

Uso por función:

- create_reservation:          [transacción previa propia: User(comprador, FOR UPDATE) →
                                Reservations vencidas asc (materialize_no_shows)] y después
                                User(comprador, FOR UPDATE) → Reservations vencidas asc (de nuevo,
                                idempotente) → ScheduledSale → SaleItems asc. Los INSERT
                                (Reservation, ReservationItem, AuditLog, strikes, suspensiones)
                                referencian filas ya bloqueadas por esta misma transacción.
- cancel_reservation_by_buyer: User(comprador, FOR UPDATE) → ScheduledSale → Reservation →
                                SaleItems asc.
- release_reservation_by_seller: User(vendedor, KEY SHARE) → SellerProfile → ScheduledSale →
                                Reservation → SaleItems asc; `releases_count = F() + 1` actualiza
                                el perfil ya bloqueado.
- cancel_reservations_for_cancelled_sale (desde sales.services.cancel_sale):
                                ScheduledSale → Reservations CONFIRMED asc → SaleItems asc. Su
                                AuditLog(actor=...) exige que el LLAMADOR bloquee el User del
                                actor (KEY SHARE) antes de la venta: cancel_sale lo hace con
                                lock_user_key_share(actor.pk) como primer paso.
- cancel_buyer_reservations_for_anonymization (desde anonymize_user_account):
                                User (FOR UPDATE) → SellerProfile propio (si existe) → Sales asc
                                → Reservations asc → SaleItems asc.

Penalizaciones (apps/penalties/services.py) dentro de esta jerarquía
=====================================================================
- materialize_no_shows bloquea User (FOR UPDATE) → Reservations vencidas por id asc (FOR UPDATE
  OF self, re-validando CONFIRMED sobre la fila bloqueada) y NO bloquea ScheduledSale. Saltar ese
  nivel es seguro porque ninguna operación bloquea una Reservation y después espera una venta, y
  una venta CLOSED ya no admite cancel_sale (fases terminadas), liberación (solo ACTIVE) ni
  cancelación del comprador (hasta ends_at - 30 min). La única operación que modificaba reservas
  de ventas CLOSED era la anonimización: anonymize_user_account materializa primero, bajo el mismo
  lock de User, y solo después cancela las reservas vivas.
- create_reservation NO debe bloquear otras ventas antes de la venta objetivo: eso rompería el
  orden por id del nivel ScheduledSale. Por eso la materialización lazy toma solo User →
  Reservation, y las reservas vencidas pertenecen a ventas CLOSED que nadie más modifica.
- La materialización lazy corre primero en su propia transacción (se confirma aunque la reserva
  termine en 403 USER_SUSPENDED) y se repite, idempotente, tras el lock del User de la
  transacción principal.
- void_strike / resolve_noshow_dispute: User admin (FOR KEY SHARE) y User comprador (FOR UPDATE)
  por id asc → strike → suspensión → disputa.

Las funciones que reciben un id de reserva primero hacen una lectura SIN lock para conocer su
`sale_id` (con filtro de propiedad: 404 si no es tuya), después bloquean la venta y luego la
reserva, y re-validan `status` sobre la fila ya bloqueada. Con `select_related` se usa siempre
`select_for_update(of=("self",))` para no bloquear filas relacionadas sin querer.

Carrera "crear reserva" vs "cancel_sale" sobre la misma venta
=============================================================
Ambas toman FOR UPDATE sobre la MISMA fila ScheduledSale, y create_reservation valida
`status == PUBLISHED` y la fase sobre la fila ya bloqueada:

- Si cancel_sale gana el lock, create espera; al commit PostgreSQL (READ COMMITTED) le entrega la
  versión nueva de la fila (status=CANCELLED) y create responde 409 SALE_PHASE_INVALID.
- Si create gana, cancel_sale espera hasta el commit de la reserva; su SELECT ... FOR UPDATE de
  reservas CONFIRMED es una sentencia posterior, la ve y la pasa a CANCELLED_BY_SELLER
  restaurando el stock.

En ningún orden queda una reserva CONFIRMED en una venta CANCELLED.

Trade-off aceptado: el FOR UPDATE sobre ScheduledSale serializa las operaciones de reserva
(crear, cancelar, liberar) de una MISMA venta. A la escala del campus (decenas de compradores por
venta, transacciones de milisegundos) es despreciable y a cambio resuelve la carrera anterior de
forma determinista. Ventas distintas siguen en paralelo.

Stock: se descuenta solo `available_stock` al reservar y se restaura con `F() + qty` al cancelar
una reserva CONFIRMED (sin Least): el invariante `initial_stock - available_stock == unidades de
reservas CONFIRMED/DELIVERED/NO_SHOW` lo preservan todas las funciones que tocan stock, y si algo
lo rompiera el CHECK de SaleItem revierte la transacción en lugar de ocultarlo.

Efectos externos: los correos se registran con transaction.on_commit() (Regla 3) con los
valores ya capturados (functools.partial), nunca con referencias tardías.
"""

import functools
import secrets
import uuid
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import datetime
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, connection, transaction
from django.db.models import F, Sum
from django.utils import timezone
from rest_framework import status

from apps.accounts.models import User
from apps.core.email import EmailService
from apps.core.exceptions import DomainError
from apps.core.services import record_audit
from apps.reservations import selectors
from apps.reservations.models import (
    ACCOUNT_DELETED_REASON,
    SALE_CANCELLED_REASON,
    Reservation,
    ReservationItem,
    ReservationStatus,
)
from apps.sales.models import SaleItem, SalePhase, SaleStatus, ScheduledSale
from apps.sales.selectors import sale_phase
from apps.sellers.models import SellerProfile

PUBLIC_CODE_PREFIX = "UT-"
PUBLIC_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"  # 31 símbolos: sin 0/O/1/I/L
PUBLIC_CODE_LENGTH = 6
PUBLIC_CODE_MAX_ATTEMPTS = 5
_PUBLIC_CODE_CONSTRAINT = "unique_reservation_public_code_per_sale"
CANCELLATION_REASON_MAX_LENGTH = 500

_RESERVABLE_PHASES = (SalePhase.UPCOMING, SalePhase.ACTIVE)
# Unidades que cuentan para max_per_buyer (blueprint §4.3).
_MAX_PER_BUYER_STATUSES = (ReservationStatus.CONFIRMED, ReservationStatus.DELIVERED)


# --- Errores ---------------------------------------------------------------------------------


def _not_found() -> DomainError:
    return DomainError("NOT_FOUND", "Reserva no encontrada.", status_code=status.HTTP_404_NOT_FOUND)


def _sale_not_found() -> DomainError:
    return DomainError("NOT_FOUND", "Venta no encontrada.", status_code=status.HTTP_404_NOT_FOUND)


def _validation_error(field: str, message: str) -> DomainError:
    return DomainError(
        "VALIDATION_ERROR", "Los datos enviados no son válidos.", details={field: [message]}
    )


def _not_confirmed(reservation: Reservation) -> DomainError:
    return DomainError(
        "RESERVATION_NOT_CONFIRMED",
        "La reserva ya no está confirmada.",
        status_code=status.HTTP_409_CONFLICT,
        details={"status": reservation.status},
    )


def _phase_invalid(message: str, sale: ScheduledSale, now: datetime) -> DomainError:
    return DomainError(
        "SALE_PHASE_INVALID",
        message,
        status_code=status.HTTP_409_CONFLICT,
        details={"status": sale.status, "phase": sale_phase(sale, now)},
    )


# --- Locks de User ---------------------------------------------------------------------------


def lock_user_key_share(user_id) -> None:
    """SELECT ... FOR KEY SHARE sobre el User: el mismo lock que tomará un INSERT con FK a él.

    Django no expone FOR KEY SHARE en el ORM. Este modo es compatible con otros KEY SHARE (los
    AuditLog que insertan los servicios de sales tras bloquear su venta) y solo choca con FOR
    UPDATE (publish_sale, anonymize_user_account, create_reservation), que también bloquean el
    User como primer paso; así ambos lados se serializan en el primer nivel de la jerarquía.
    """
    table = connection.ops.quote_name(User._meta.db_table)
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT 1 FROM {table} WHERE id = %s FOR KEY SHARE", [user_id])


# --- Punto de enganche de penalizaciones -----------------------------------------------------


def materialize_buyer_no_shows(buyer: User) -> None:
    """Materializa las ausencias del comprador en su PROPIA transacción (se confirma aunque la
    operación que la invoca termine con error, p. ej. 403 USER_SUSPENDED)."""
    # Import diferido: penalties depende de reservations, no al revés a nivel de módulo.
    from apps.penalties.services import materialize_no_shows

    materialize_no_shows(user_id=buyer.pk)


def active_suspension_for(locked_buyer: User, now: datetime):
    """Suspensión activa del comprador (o None), tras re-materializar sus ausencias.

    Exige el User del comprador ya bloqueado FOR UPDATE por el llamador: la materialización y la
    lectura de la suspensión ocurren bajo ese mismo lock (idempotente si ya se materializó).
    """
    from apps.penalties import selectors as penalty_selectors
    from apps.penalties.services import materialize_for_locked_user

    materialize_for_locked_user(locked_buyer, now)
    return penalty_selectors.get_active_suspension(locked_buyer.pk, now)


# --- Validación de entrada -------------------------------------------------------------------


def _parse_uuid(value, field: str) -> uuid.UUID:
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        raise _validation_error(field, "Debe ser un UUID válido.") from None


def _normalize_items(items) -> dict[uuid.UUID, int]:
    """[{sale_item_id, quantity}, ...] -> {sale_item_id: quantity}. Rechaza duplicados."""
    if not isinstance(items, list | tuple) or not items:
        raise _validation_error("items", "Indica al menos un producto.")
    requested: dict[uuid.UUID, int] = {}
    for entry in items:
        if not isinstance(entry, Mapping):
            raise _validation_error("items", "Cada producto debe indicar sale_item_id y quantity.")
        item_id = _parse_uuid(entry.get("sale_item_id"), "items")
        quantity = entry.get("quantity")
        if not isinstance(quantity, int) or isinstance(quantity, bool) or quantity < 1:
            raise _validation_error("items", "La cantidad debe ser un entero mayor o igual a 1.")
        if item_id in requested:
            raise _validation_error("items", "No repitas el mismo producto en la reserva.")
        requested[item_id] = quantity
    return requested


# --- Utilidades internas ---------------------------------------------------------------------


def generate_public_code() -> str:
    """UT-XXXXXX con 6 símbolos de un alfabeto sin caracteres ambiguos (blueprint §7)."""
    suffix = "".join(secrets.choice(PUBLIC_CODE_ALPHABET) for _ in range(PUBLIC_CODE_LENGTH))
    return f"{PUBLIC_CODE_PREFIX}{suffix}"


def _violated_constraint(exc: IntegrityError) -> str | None:
    diag = getattr(exc.__cause__, "diag", None)
    return getattr(diag, "constraint_name", None)


def _create_with_public_code(**fields) -> Reservation:
    """Crea la Reservation reintentando ante colisión de public_code.

    Cada intento corre en un savepoint (atomic anidado): una colisión revierte solo ese INSERT y
    la transacción externa (locks y descuento de stock) sigue intacta. Cualquier otra violación
    de integridad se relanza.
    """
    for _ in range(PUBLIC_CODE_MAX_ATTEMPTS):
        try:
            with transaction.atomic():
                return Reservation.objects.create(public_code=generate_public_code(), **fields)
        except IntegrityError as exc:
            if _violated_constraint(exc) != _PUBLIC_CODE_CONSTRAINT:
                raise
    raise DomainError(
        "PUBLIC_CODE_GENERATION_FAILED",
        "No pudimos generar el código de la reserva. Intenta de nuevo.",
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def _same_payload(
    reservation: Reservation, sale_id: uuid.UUID, requested: dict[uuid.UUID, int]
) -> bool:
    stored = {line.sale_item_id: line.quantity for line in reservation.items.all()}
    return reservation.sale_id == sale_id and stored == requested


def _restore_stock(reservations: Iterable[Reservation], now: datetime) -> None:
    """Devuelve al stock las unidades de reservas CONFIRMED que se están cancelando.

    Bloquea los SaleItem por id ascendente (último nivel de la jerarquía) y aplica un UPDATE
    con F() por ítem, agregando las cantidades de todas las reservas.
    """
    totals: dict[uuid.UUID, int] = defaultdict(int)
    lines = ReservationItem.objects.filter(reservation__in=list(reservations)).values_list(
        "sale_item_id", "quantity"
    )
    for sale_item_id, quantity in lines:
        totals[sale_item_id] += quantity
    item_ids = sorted(totals)
    list(
        SaleItem.objects.select_for_update()
        .filter(pk__in=item_ids)
        .order_by("id")
        .values_list("id", flat=True)
    )
    for item_id in item_ids:
        SaleItem.objects.filter(pk=item_id).update(
            available_stock=F("available_stock") + totals[item_id], updated_at=now
        )


def _notify(send, /, **kwargs) -> None:
    """Registra el correo para después del commit, con los valores ya capturados."""
    transaction.on_commit(functools.partial(send, **kwargs))


def _lines_for_email(lines: Iterable[ReservationItem]) -> list[tuple[str, int, Decimal]]:
    return [(line.item_name_snapshot, line.quantity, line.unit_price_snapshot) for line in lines]


# --- Crear -----------------------------------------------------------------------------------


def create_reservation(
    buyer: User, *, sale_id, items, client_request_id
) -> tuple[Reservation, bool]:
    """Crea una reserva CONFIRMED. Devuelve (reserva, creada).

    Idempotencia por (buyer, client_request_id): si ya existe con el mismo payload (venta,
    productos y cantidades) devuelve la original con creada=False, sin descontar stock ni
    reenviar el correo; con otro payload responde 409 IDEMPOTENCY_KEY_REUSED.
    """
    if buyer.email_verified_at is None:
        raise DomainError(
            "EMAIL_NOT_VERIFIED",
            "Verifica tu correo antes de reservar.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    request_id = _parse_uuid(client_request_id, "client_request_id")
    sale_uuid = _parse_uuid(sale_id, "sale_id")
    requested = _normalize_items(items)

    # 0) Ausencias vencidas: transacción propia y confirmada ANTES de la principal, para que el
    #    rollback de un 403 USER_SUSPENDED no revierta los NO_SHOW, strikes y suspensiones.
    #    Va después de las validaciones: un correo sin verificar o un payload inválido no escriben.
    materialize_buyer_no_shows(buyer)

    with transaction.atomic():
        # 1) Comprador: serializa sus reservas (idempotencia, tope de activas, max_per_buyer).
        locked_buyer = User.objects.select_for_update().get(pk=buyer.pk)
        suspension = active_suspension_for(locked_buyer, timezone.now())

        existing = (
            Reservation.objects.filter(buyer=locked_buyer, client_request_id=request_id)
            .prefetch_related("items")
            .first()
        )
        if existing is not None:
            if not _same_payload(existing, sale_uuid, requested):
                raise DomainError(
                    "IDEMPOTENCY_KEY_REUSED",
                    "Ese client_request_id ya se usó para otra reserva distinta.",
                    status_code=status.HTTP_409_CONFLICT,
                )
            return existing, False

        if suspension is not None:
            raise DomainError(
                "USER_SUSPENDED",
                "Tu cuenta tiene una suspensión activa y no puede reservar por ahora.",
                status_code=status.HTTP_403_FORBIDDEN,
                details={"ends_at": suspension.ends_at},
            )

        limit = settings.MAX_ACTIVE_RESERVATIONS_PER_BUYER
        active = Reservation.objects.filter(
            buyer=locked_buyer, status=ReservationStatus.CONFIRMED
        ).count()
        if active >= limit:
            raise DomainError(
                "TOO_MANY_ACTIVE_RESERVATIONS",
                f"Ya tienes {limit} reservas activas. Retira o cancela alguna antes de reservar.",
                status_code=status.HTTP_409_CONFLICT,
                details={"limit": limit, "active": active},
            )

        # 2) Venta: el estado y la fase se validan sobre la fila YA bloqueada.
        sale = (
            ScheduledSale.objects.select_for_update(of=("self",))
            .select_related("seller")
            .filter(pk=sale_uuid)
            .first()
        )
        if sale is None:
            raise _sale_not_found()
        now = timezone.now()
        if sale.status != SaleStatus.PUBLISHED or sale_phase(sale, now) not in _RESERVABLE_PHASES:
            raise _phase_invalid("Esta venta no admite reservas en este momento.", sale, now)
        if sale.seller.user_id == locked_buyer.id:
            raise DomainError(
                "CANNOT_RESERVE_OWN_SALE",
                "No puedes reservar en tu propia venta.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        # 3) Productos: FOR UPDATE por id ascendente (anti-deadlock).
        item_ids = sorted(requested)
        locked_items = list(
            SaleItem.objects.select_for_update()
            .filter(pk__in=item_ids, sale=sale, is_active=True)
            .order_by("id")
        )
        missing = set(item_ids) - {item.id for item in locked_items}
        if missing:
            raise DomainError(
                "NOT_FOUND",
                "Algún producto no existe o no está disponible en esta venta.",
                status_code=status.HTTP_404_NOT_FOUND,
                details={"sale_item_ids": sorted(str(item_id) for item_id in missing)},
            )

        already_reserved = dict(
            ReservationItem.objects.filter(
                reservation__buyer=locked_buyer,
                reservation__sale=sale,
                reservation__status__in=_MAX_PER_BUYER_STATUSES,
                sale_item_id__in=item_ids,
            )
            .values("sale_item_id")
            .annotate(total=Sum("quantity"))
            .values_list("sale_item_id", "total")
        )
        for item in locked_items:
            quantity = requested[item.id]
            prior = already_reserved.get(item.id, 0)
            if prior + quantity > item.max_per_buyer:
                raise DomainError(
                    "MAX_PER_BUYER_EXCEEDED",
                    f"Puedes reservar como máximo {item.max_per_buyer} unidades de «{item.name}».",
                    status_code=status.HTTP_409_CONFLICT,
                    details={
                        "sale_item_id": str(item.id),
                        "max_per_buyer": item.max_per_buyer,
                        "already_reserved": prior,
                        "requested": quantity,
                    },
                )
            if item.available_stock < quantity:
                raise DomainError(
                    "INSUFFICIENT_STOCK",
                    f"No hay stock suficiente de «{item.name}».",
                    status_code=status.HTTP_409_CONFLICT,
                    details={
                        "sale_item_id": str(item.id),
                        "available_stock": item.available_stock,
                        "requested": quantity,
                    },
                )

        # 4) Efectos: descuento de stock, reserva, líneas con snapshot, auditoría y correo.
        for item in locked_items:
            SaleItem.objects.filter(pk=item.pk).update(
                available_stock=F("available_stock") - requested[item.id], updated_at=now
            )
        total = sum((item.unit_price * requested[item.id] for item in locked_items), Decimal("0"))
        reservation = _create_with_public_code(
            sale=sale,
            buyer=locked_buyer,
            client_request_id=request_id,
            total_amount_snapshot=total,
        )
        lines = ReservationItem.objects.bulk_create(
            [
                ReservationItem(
                    reservation=reservation,
                    sale_item=item,
                    item_name_snapshot=item.name,
                    unit_price_snapshot=item.unit_price,
                    quantity=requested[item.id],
                )
                for item in locked_items
            ]
        )
        record_audit(
            actor=locked_buyer,
            action="RESERVATION_CREATED",
            entity_type="Reservation",
            entity_id=reservation.id,
            metadata={
                "sale_id": str(sale.id),
                "items": {str(item.id): requested[item.id] for item in locked_items},
            },
        )
        _notify(
            EmailService.send_reservation_confirmed,
            to_email=locked_buyer.email,
            venture_name=sale.seller.venture_name,
            sale_title=sale.title,
            location_text=sale.location_text,
            starts_at=sale.starts_at,
            ends_at=sale.ends_at,
            public_code=reservation.public_code,
            lines=_lines_for_email(lines),
            total=total,
        )
        # Import diferido: notifications depende de sales/accounts, no al revés a nivel de módulo.
        from apps.notifications.services import schedule_new_reservation_push

        schedule_new_reservation_push(
            seller_user_id=sale.seller.user_id,
            sale_id=sale.id,
            sale_title=sale.title,
            reservation_id=reservation.id,
            public_code=reservation.public_code,
            total_units=sum(line.quantity for line in lines),
            total_amount=total,
        )
    return reservation, True


# --- Cancelar (comprador) --------------------------------------------------------------------


def cancel_reservation_by_buyer(buyer: User, reservation_id: uuid.UUID) -> Reservation:
    """CONFIRMED -> CANCELLED_BY_BUYER hasta ends_at - 30 min. Restaura stock; 0 strikes."""
    with transaction.atomic():
        sale_id = (
            Reservation.objects.filter(pk=reservation_id, buyer=buyer)
            .values_list("sale_id", flat=True)
            .first()
        )
        if sale_id is None:
            raise _not_found()
        # User primero: el AuditLog(actor=buyer) toma KEY SHARE sobre esta fila.
        User.objects.select_for_update().get(pk=buyer.pk)
        sale = (
            ScheduledSale.objects.select_for_update(of=("self",))
            .select_related("seller")
            .get(pk=sale_id)
        )
        reservation = Reservation.objects.select_for_update().get(pk=reservation_id, buyer=buyer)
        if reservation.status != ReservationStatus.CONFIRMED:
            raise _not_confirmed(reservation)

        now = timezone.now()
        deadline = selectors.cancel_deadline_at(sale)
        if now > deadline:
            raise DomainError(
                "CANCELLATION_WINDOW_CLOSED",
                "Ya no puedes cancelar esta reserva: la cancelación libre cierra "
                f"{settings.CANCELLATION_CUTOFF_MINUTES} minutos antes del fin de la venta.",
                status_code=status.HTTP_409_CONFLICT,
                details={"cancel_deadline_at": deadline},
            )

        _restore_stock([reservation], now)
        reservation.status = ReservationStatus.CANCELLED_BY_BUYER
        reservation.cancelled_at = now
        reservation.save(update_fields=["status", "cancelled_at", "updated_at"])
        record_audit(
            actor=buyer,
            action="RESERVATION_CANCELLED_BY_BUYER",
            entity_type="Reservation",
            entity_id=reservation.id,
            metadata={"sale_id": str(sale.id)},
        )
        _notify(
            EmailService.send_reservation_cancelled_by_buyer,
            to_email=buyer.email,
            venture_name=sale.seller.venture_name,
            sale_title=sale.title,
            public_code=reservation.public_code,
        )
    reservation.sale = sale
    return reservation


# --- Liberar (vendedor) ----------------------------------------------------------------------


def release_reservation_by_seller(
    seller_profile: SellerProfile, reservation_id: uuid.UUID, *, reason: str
) -> Reservation:
    """CONFIRMED -> CANCELLED_BY_SELLER (liberación) en fase ACTIVE tras el candado de 30 min.

    Restaura stock, 0 strikes al comprador, incrementa SellerProfile.releases_count y notifica
    al comprador después del commit.
    """
    reason = reason.strip() if isinstance(reason, str) else ""
    if not reason:
        raise DomainError(
            "RELEASE_REASON_REQUIRED",
            "Indica el motivo de la liberación.",
            details={"reason": ["Este campo es obligatorio."]},
        )
    if len(reason) > CANCELLATION_REASON_MAX_LENGTH:
        raise _validation_error("reason", f"Máximo {CANCELLATION_REASON_MAX_LENGTH} caracteres.")

    with transaction.atomic():
        sale_id = (
            Reservation.objects.filter(pk=reservation_id, sale__seller=seller_profile)
            .values_list("sale_id", flat=True)
            .first()
        )
        if sale_id is None:
            raise _not_found()
        # User del vendedor primero, en modo KEY SHARE (ver docstring del módulo).
        lock_user_key_share(seller_profile.user_id)
        profile = SellerProfile.objects.select_for_update().get(pk=seller_profile.pk)
        if not profile.is_active:
            raise DomainError(
                "NOT_A_SELLER",
                "Necesitas un perfil de vendedor activo.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        sale = ScheduledSale.objects.select_for_update().get(pk=sale_id, seller=profile)
        reservation = (
            Reservation.objects.select_for_update(of=("self",))
            .select_related("buyer")
            .get(pk=reservation_id, sale=sale)
        )
        reservation.sale = sale
        if reservation.status != ReservationStatus.CONFIRMED:
            raise _not_confirmed(reservation)

        now = timezone.now()
        if sale_phase(sale, now) != SalePhase.ACTIVE:
            raise _phase_invalid(
                "Solo puedes liberar reservas mientras la venta está activa.", sale, now
            )
        available_at = selectors.release_available_at(reservation)
        if now < available_at:
            raise DomainError(
                "RELEASE_LOCK_ACTIVE",
                f"Podrás liberar esta reserva {settings.RELEASE_LOCK_MINUTES} minutos después "
                "de que la venta esté activa y la reserva exista.",
                status_code=status.HTTP_409_CONFLICT,
                details={"release_available_at": available_at},
            )

        _restore_stock([reservation], now)
        reservation.status = ReservationStatus.CANCELLED_BY_SELLER
        reservation.cancelled_at = now
        reservation.cancellation_reason = reason
        reservation.save(
            update_fields=["status", "cancelled_at", "cancellation_reason", "updated_at"]
        )
        SellerProfile.objects.filter(pk=profile.pk).update(
            releases_count=F("releases_count") + 1, updated_at=now
        )
        record_audit(
            actor=profile.user,
            action="RESERVATION_RELEASED",
            entity_type="Reservation",
            entity_id=reservation.id,
            metadata={"sale_id": str(sale.id)},
        )
        _notify(
            EmailService.send_reservation_released,
            to_email=reservation.buyer.email,
            venture_name=profile.venture_name,
            sale_title=sale.title,
            public_code=reservation.public_code,
            reason=reason,
        )
    return reservation


# --- Cancelaciones en bloque (sales y accounts) ----------------------------------------------


def cancel_reservations_for_cancelled_sale(sale: ScheduledSale, *, actor) -> int:
    """Cancela todas las CONFIRMED de una venta que se está cancelando (sales.cancel_sale).

    CONFIRMED -> CANCELLED_BY_SELLER con motivo SALE_CANCELLED, restaura stock, 0 strikes y
    notifica a cada comprador tras el commit. Debe invocarse dentro de la transacción de
    cancel_sale; re-bloquear la venta aquí es inmediato en esa transacción y garantiza la
    jerarquía si se invocara sola. Devuelve cuántas reservas canceló.
    """
    with transaction.atomic():
        locked_sale = (
            ScheduledSale.objects.select_for_update(of=("self",))
            .select_related("seller")
            .get(pk=sale.pk)
        )
        reservations = list(
            Reservation.objects.select_for_update(of=("self",))
            .select_related("buyer")
            .filter(sale=locked_sale, status=ReservationStatus.CONFIRMED)
            .order_by("id")
        )
        if not reservations:
            return 0

        now = timezone.now()
        _restore_stock(reservations, now)
        Reservation.objects.filter(pk__in=[r.pk for r in reservations]).update(
            status=ReservationStatus.CANCELLED_BY_SELLER,
            cancelled_at=now,
            cancellation_reason=SALE_CANCELLED_REASON,
            updated_at=now,
        )
        for reservation in reservations:
            record_audit(
                actor=actor,
                action="RESERVATION_CANCELLED_BY_SALE",
                entity_type="Reservation",
                entity_id=reservation.id,
                metadata={"sale_id": str(locked_sale.id)},
            )
            _notify(
                EmailService.send_reservation_cancelled_by_sale,
                to_email=reservation.buyer.email,
                venture_name=locked_sale.seller.venture_name,
                sale_title=locked_sale.title,
                public_code=reservation.public_code,
            )
    return len(reservations)


def cancel_buyer_reservations_for_anonymization(user: User) -> int:
    """Cancela todas las CONFIRMED del comprador que elimina su cuenta (anonymize_user_account).

    CONFIRMED -> CANCELLED_BY_BUYER con motivo ACCOUNT_DELETED, sin ventana de 30 min y sin
    correo (el email se anonimiza en la misma transacción). Respeta la jerarquía literal: User
    → SellerProfile propio (si existe) → Sales asc → Reservations asc → SaleItems asc; así la
    lógica de vendedor que anonymize ejecuta después opera sobre un perfil ya bloqueado. Los
    re-bloqueos dentro de la transacción del llamador son inmediatos. Devuelve cuántas canceló.
    """
    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        list(
            SellerProfile.objects.select_for_update()
            .filter(user=locked_user)
            .values_list("id", flat=True)
        )
        sale_ids = sorted(
            set(
                Reservation.objects.filter(
                    buyer=locked_user, status=ReservationStatus.CONFIRMED
                ).values_list("sale_id", flat=True)
            )
        )
        if not sale_ids:
            return 0
        list(
            ScheduledSale.objects.select_for_update()
            .filter(pk__in=sale_ids)
            .order_by("id")
            .values_list("id", flat=True)
        )
        reservations = list(
            Reservation.objects.select_for_update()
            .filter(buyer=locked_user, status=ReservationStatus.CONFIRMED)
            .order_by("id")
        )

        now = timezone.now()
        _restore_stock(reservations, now)
        Reservation.objects.filter(pk__in=[r.pk for r in reservations]).update(
            status=ReservationStatus.CANCELLED_BY_BUYER,
            cancelled_at=now,
            cancellation_reason=ACCOUNT_DELETED_REASON,
            updated_at=now,
        )
        for reservation in reservations:
            record_audit(
                actor=locked_user,
                action="RESERVATION_CANCELLED_ACCOUNT_DELETED",
                entity_type="Reservation",
                entity_id=reservation.id,
                metadata={"sale_id": str(reservation.sale_id)},
            )
    return len(reservations)
