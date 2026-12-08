"""TEMPORAL — Spike ADR 0001: `transaction.atomic()` + `select_for_update()` a través del pooler
de Neon (PgBouncer en modo transacción).

Lanza 2 hilos, cada uno con su propia conexión, que bloquean la MISMA fila de una tabla
desechable (`spike_neon_lock`) y comprueba que el segundo espera al primero (serialización
real), sin errores de PgBouncer ni deadlocks. También recorre un `.iterator()` en autocommit
para confirmar que DISABLE_SERVER_SIDE_CURSORS evita cursores WITH HOLD a través del pooler.

Garantías:
- Antes de abrir cualquier conexión exige host `-pooler`, DISABLE_SERVER_SIDE_CURSORS=True y
  CONN_MAX_AGE=0; si algo falla, se detiene sin conectar.
- No toca tablas de la app: crea y borra (en `finally`) su propia tabla `spike_neon_lock`, y al
  final verifica con una consulta de solo lectura que ya no existe.
- Nunca imprime la URL, el usuario, la contraseña ni el nombre de la base: solo el host
  enmascarado.

Uso:
    # Contra el PostgreSQL local de tests (único modo que omite el chequeo -pooler):
    DJANGO_SETTINGS_MODULE=config.settings.test python manage.py neon_lock_spike --local-test
    # Contra Neon: ver docs/architecture/adr/0001-neon-pooler-locking.md.

Se elimina cuando el ADR 0001 quede aceptado y no se necesite repetir la medición.
"""

import threading
import time
from functools import cache

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, connections, models, transaction

ALIAS = "default"
TABLE = "spike_neon_lock"
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
POOLER_MARK = "-pooler"
# El segundo hilo debe esperar al menos este porcentaje de `hold` para contar como serializado.
WAIT_TOLERANCE = 0.9


# --- Guardas (sin conectar) -------------------------------------------------------------------


def mask_host(host: str) -> str:
    """`ep-cool-darkness-123456-pooler.us-east-2.aws.neon.tech` -> `ep-c****-pooler.us-east-2...`.

    Oculta casi todo el endpoint-id; deja visibles el sufijo -pooler y el dominio/región.
    """
    if not host:
        return "(vacío)"
    if host in LOCAL_HOSTS:
        return host
    first, _, rest = host.partition(".")
    suffix = POOLER_MARK if first.endswith(POOLER_MARK) else ""
    core = first[: len(first) - len(suffix)] if suffix else first
    visible = core[:4] if core.startswith("ep-") else core[:1]
    masked = f"{visible}****{suffix}"
    return f"{masked}.{rest}" if rest else masked


def check_preconditions(db: dict, *, local_test: bool) -> None:
    """Valida la configuración de la conexión ANTES de abrirla. Lanza CommandError si falla."""
    engine = db.get("ENGINE", "")
    host = (db.get("HOST") or "").strip()
    if "postgresql" not in engine:
        raise CommandError(f"ENGINE debe ser PostgreSQL (actual: {engine or 'vacío'}).")

    if local_test:
        if host not in LOCAL_HOSTS:
            raise CommandError(
                f"--local-test solo se permite contra un host local; host={mask_host(host)}."
            )
        return  # CONN_MAX_AGE y DISABLE_SERVER_SIDE_CURSORS se fuerzan en memoria.

    errors = []
    if POOLER_MARK not in host:
        errors.append(f"el host no es la cadena -pooler de Neon (host={mask_host(host)})")
    if db.get("DISABLE_SERVER_SIDE_CURSORS") is not True:
        errors.append("DISABLE_SERVER_SIDE_CURSORS debe ser True")
    if db.get("CONN_MAX_AGE") != 0:
        errors.append(f"CONN_MAX_AGE debe ser 0 (actual: {db.get('CONN_MAX_AGE')!r})")
    if errors:
        raise CommandError("Precondiciones no cumplidas, no se conectó: " + "; ".join(errors))


def _sanitizer(db: dict):
    """Elimina de los mensajes de error cualquier dato sensible de la conexión."""
    secrets = [(str(db.get(key) or ""), f"<{key.lower()}>") for key in ("PASSWORD", "USER", "NAME")]
    host = str(db.get("HOST") or "")
    masked_host = mask_host(host)

    def sanitize(text: str) -> str:
        if host:
            text = text.replace(host, masked_host)
        for value, placeholder in secrets:
            if value:
                text = text.replace(value, placeholder)
        return text

    return sanitize


# --- Tabla desechable -------------------------------------------------------------------------


@cache
def spike_model() -> type[models.Model]:
    """Modelo construido en tiempo de ejecución con un app_label fuera de INSTALLED_APPS: no
    aparece en get_models() ni en makemigrations. Se cachea para registrarlo una sola vez."""

    class SpikeNeonLock(models.Model):
        id = models.IntegerField(primary_key=True)
        counter = models.IntegerField(default=0)

        class Meta:
            app_label = "neon_spike"
            db_table = TABLE
            managed = False

    return SpikeNeonLock


def table_exists() -> bool:
    """Consulta de solo lectura sobre el catálogo."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass(%s)", [f"public.{TABLE}"])
        return cursor.fetchone()[0] is not None


# --- Hilos ------------------------------------------------------------------------------------


def _worker(name, model, barrier, t0, hold, results, sanitize):
    record = {"name": name, "pid": None, "error": None}
    try:
        barrier.wait(timeout=30)
        record["start"] = time.monotonic() - t0
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_backend_pid()")
                record["pid"] = cursor.fetchone()[0]
            row = model.objects.select_for_update().get(pk=1)
            record["acquired"] = time.monotonic() - t0
            time.sleep(hold)
            row.counter += 1
            row.save(update_fields=["counter"])
        record["released"] = time.monotonic() - t0
    except Exception as exc:  # noqa: BLE001 - se reporta cualquier fallo del pooler
        record["error"] = f"{type(exc).__name__}: {sanitize(str(exc))}"
    finally:
        connection.close()
        results.append(record)


class Command(BaseCommand):
    help = "TEMPORAL (ADR 0001): verifica select_for_update() a través del pooler de Neon."

    def add_arguments(self, parser):
        parser.add_argument(
            "--local-test",
            action="store_true",
            help="Prueba contra el PostgreSQL local (host localhost); omite el chequeo -pooler.",
        )
        parser.add_argument(
            "--hold-seconds",
            type=float,
            default=2.0,
            help="Tiempo que cada hilo retiene el lock (por defecto 2 s).",
        )

    def handle(self, *args, local_test: bool, hold_seconds: float, **options):
        if hold_seconds <= 0:
            raise CommandError("--hold-seconds debe ser mayor que 0.")

        db = connections.settings[ALIAS]  # dict compartido por todos los hilos; no conecta
        check_preconditions(db, local_test=local_test)
        sanitize = _sanitizer(db)

        overridden = {}
        if local_test:
            for key, value in (("DISABLE_SERVER_SIDE_CURSORS", True), ("CONN_MAX_AGE", 0)):
                overridden[key] = db.get(key, _MISSING)
                db[key] = value

        try:
            connections.close_all()  # cualquier conexión previa se reabre con esta config
            report = self._run(db, hold_seconds, sanitize)
        finally:
            for key, value in overridden.items():
                if value is _MISSING:
                    db.pop(key, None)
                else:
                    db[key] = value
            connections.close_all()

        self._print(report, db, local_test, hold_seconds)
        if not report["passed"]:
            raise CommandError("Spike FALLÓ: revisa los detalles de arriba.")

    # --- Ejecución ----------------------------------------------------------------------------

    def _run(self, db: dict, hold: float, sanitize) -> dict:
        model = spike_model()
        report = {
            "server_version": None,
            "settings": {
                "DISABLE_SERVER_SIDE_CURSORS": db.get("DISABLE_SERVER_SIDE_CURSORS"),
                "CONN_MAX_AGE": db.get("CONN_MAX_AGE"),
                "sslmode": (db.get("OPTIONS") or {}).get("sslmode", "(por defecto)"),
            },
            "threads": [],
            "iterator": None,
            "final_counter": None,
            "errors": [],
            "table_dropped": None,
        }
        try:
            with connection.cursor() as cursor:
                cursor.execute("SHOW server_version")
                report["server_version"] = cursor.fetchone()[0]
            with connection.schema_editor() as editor:
                editor.create_model(model)
            model.objects.create(id=1, counter=0)
            model.objects.create(id=2, counter=0)

            barrier = threading.Barrier(2)
            results: list[dict] = []
            t0 = time.monotonic()
            threads = [
                threading.Thread(
                    target=_worker,
                    args=(name, model, barrier, t0, hold, results, sanitize),
                    name=f"neon-spike-{name}",
                )
                for name in ("A", "B")
            ]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(timeout=hold * 4 + 60)
            report["threads"] = sorted(results, key=lambda r: r.get("acquired", float("inf")))
            if len(results) != 2 or any(t.is_alive() for t in threads):
                report["errors"].append("Algún hilo no terminó a tiempo.")

            # Autocommit: aquí un cursor de servidor sería WITH HOLD y rompería con PgBouncer.
            report["iterator"] = [
                obj.id for obj in model.objects.order_by("id").iterator(chunk_size=1)
            ]
            report["final_counter"] = model.objects.get(pk=1).counter
        except Exception as exc:  # noqa: BLE001
            report["errors"].append(f"{type(exc).__name__}: {sanitize(str(exc))}")
        finally:
            try:
                with connection.cursor() as cursor:
                    cursor.execute(f"DROP TABLE IF EXISTS {TABLE}")
            except Exception as exc:  # noqa: BLE001
                report["errors"].append(f"DROP falló: {type(exc).__name__}: {sanitize(str(exc))}")
            connection.close()

        # Verificación final en una conexión nueva, solo lectura.
        try:
            report["table_dropped"] = not table_exists()
        except Exception as exc:  # noqa: BLE001
            report["errors"].append(
                f"Verificación de limpieza falló: {type(exc).__name__}: {sanitize(str(exc))}"
            )
        finally:
            connection.close()

        report["serialized"], report["wait_seconds"] = self._serialization(report, hold)
        report["passed"] = (
            not report["errors"]
            and all(t["error"] is None for t in report["threads"])
            and report["serialized"]
            and report["final_counter"] == 2
            and report["iterator"] == [1, 2]
            and report["table_dropped"] is True
        )
        return report

    @staticmethod
    def _serialization(report: dict, hold: float) -> tuple[bool, float | None]:
        threads = report["threads"]
        if len(threads) != 2 or any("acquired" not in t for t in threads):
            return False, None
        first, second = threads
        wait = second["acquired"] - second["start"]
        serialized = (
            second["acquired"] - first["acquired"] >= hold * WAIT_TOLERANCE
            and wait >= hold * WAIT_TOLERANCE
        )
        return serialized, wait

    # --- Salida -------------------------------------------------------------------------------

    def _print(self, report: dict, db: dict, local_test: bool, hold: float) -> None:
        out = self.stdout.write

        def ms(value):
            return "-" if value is None else f"{value * 1000:8.1f}"

        out("== Spike ADR 0001: select_for_update() vía pooler ==")
        out(f"modo:            {'LOCAL (postgres-test)' if local_test else 'NEON POOLER'}")
        out(f"host:            {mask_host((db.get('HOST') or '').strip())}")
        out(f"servidor:        PostgreSQL {report['server_version'] or '?'}")
        for key, value in report["settings"].items():
            out(f"{key + ':':<17} {value}")
        out(f"hold por hilo:   {hold:.2f} s")
        out("")
        out("hilo  backend_pid   inicio_ms  lock_ms  liberado_ms  error")
        for t in report["threads"]:
            out(
                f"{t['name']:<5} {str(t['pid']):<11} {ms(t.get('start'))}  {ms(t.get('acquired'))}"
                f"  {ms(t.get('released'))}     {t['error'] or '-'}"
            )
        out("")
        wait = report["wait_seconds"]
        out(f"espera del 2.º hilo por el lock: {ms(wait).strip()} ms")
        out(f"serialización real:              {'sí' if report['serialized'] else 'no'}")
        out(f"contador final (esperado 2):     {report['final_counter']}")
        out(f".iterator() en autocommit:       {report['iterator']}")
        for error in report["errors"]:
            out(f"error: {error}")
        dropped = report["table_dropped"]
        out(
            f"tabla {TABLE} eliminada:  "
            + ("sí" if dropped else "NO" if dropped is False else "no verificado")
        )
        out(f"RESULTADO: {'PASS' if report['passed'] else 'FAIL'}")


_MISSING = object()
