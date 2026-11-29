"""Comando temporal neon_lock_spike (ADR 0001). Nunca contra Neon: guardas sin conexión y una
corrida --local-test sobre el PostgreSQL 16 local de tests (hilos reales, transaction=True)."""

from io import StringIO

import pytest
from django.core.management import CommandError, call_command
from django.db import connection, connections

from apps.core.management.commands.neon_lock_spike import (
    TABLE,
    check_preconditions,
    mask_host,
    table_exists,
)

NEON_HOST = "ep-cool-darkness-123456-pooler.us-east-2.aws.neon.tech"
PG = "django.db.backends.postgresql"


def neon_db(**overrides) -> dict:
    db = {
        "ENGINE": PG,
        "HOST": NEON_HOST,
        "CONN_MAX_AGE": 0,
        "DISABLE_SERVER_SIDE_CURSORS": True,
    }
    db.update(overrides)
    return db


# --- Guardas (sin conexión) -------------------------------------------------------------------


def test_preconditions_accept_neon_pooler_config():
    check_preconditions(neon_db(), local_test=False)


@pytest.mark.parametrize(
    "overrides,fragment",
    [
        ({"HOST": "ep-cool-darkness-123456.us-east-2.aws.neon.tech"}, "-pooler"),
        ({"DISABLE_SERVER_SIDE_CURSORS": False}, "DISABLE_SERVER_SIDE_CURSORS"),
        ({"DISABLE_SERVER_SIDE_CURSORS": None}, "DISABLE_SERVER_SIDE_CURSORS"),
        ({"CONN_MAX_AGE": 600}, "CONN_MAX_AGE"),
        ({"CONN_MAX_AGE": None}, "CONN_MAX_AGE"),
        ({"ENGINE": "django.db.backends.sqlite3"}, "ENGINE"),
    ],
)
def test_preconditions_reject_unsafe_config(overrides, fragment):
    with pytest.raises(CommandError, match=fragment):
        check_preconditions(neon_db(**overrides), local_test=False)


def test_local_test_mode_only_allows_local_hosts():
    check_preconditions(neon_db(HOST="localhost", CONN_MAX_AGE=600), local_test=True)
    with pytest.raises(CommandError, match="--local-test"):
        check_preconditions(neon_db(), local_test=True)


def test_mask_host_hides_endpoint_id():
    masked = mask_host(NEON_HOST)
    assert masked == "ep-c****-pooler.us-east-2.aws.neon.tech"
    assert "cool-darkness-123456" not in masked
    assert mask_host("localhost") == "localhost"


def test_command_refuses_non_pooler_host_without_touching_the_db():
    # Sin marca django_db: cualquier intento de conexión haría fallar el test con RuntimeError.
    with pytest.raises(CommandError, match="no se conectó"):
        call_command("neon_lock_spike", stdout=StringIO())


# --- Corrida real contra postgres-test --------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_local_spike_serializes_two_threads_and_drops_its_table():
    db = connections.settings["default"]
    before = {k: db.get(k) for k in ("DISABLE_SERVER_SIDE_CURSORS", "CONN_MAX_AGE")}
    out = StringIO()

    call_command("neon_lock_spike", "--local-test", "--hold-seconds", "0.5", stdout=out)

    output = out.getvalue()
    assert "RESULTADO: PASS" in output
    assert "serialización real:              sí" in output
    assert "contador final (esperado 2):     2" in output
    assert f"tabla {TABLE} eliminada:  sí" in output
    # Nunca expone credenciales ni el nombre de la base.
    for key in ("USER", "PASSWORD", "NAME"):
        assert str(db[key]) not in output
    assert not table_exists()
    # Los overrides en memoria de --local-test se revierten.
    assert {k: db.get(k) for k in before} == before
    connection.close()
