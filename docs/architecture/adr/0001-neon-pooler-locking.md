# ADR 0001: Bloqueo de filas (`select_for_update()`) a través del pooler de Neon

- **Estado:** **Aceptado**. Validado contra la rama development de Neon (host `-pooler`) el 29 de noviembre de 2026.
- **Fecha:** 2026-11-29
- **Rama:** `fix/campus-nat-throttling-and-neon-spike`
- **Referencia arquitectónica:** `docs/architecture/blueprint-v1.2-final.md` (§2 Infraestructura: Neon `-pooler`, `DISABLE_SERVER_SIDE_CURSORS = True`, `CONN_MAX_AGE = 0`; §12 Fase 1b, Spike 3: `SELECT ... FOR UPDATE` sobre Neon pooler)
- **Herramienta del spike:** `backend/apps/core/management/commands/neon_lock_spike.py`

---

## 1. Contexto y requisitos

La concurrencia de U-Trade depende de bloqueos de fila dentro de transacciones (Regla 4 de `CLAUDE.md`):

- Las reservas bloquean `SaleItem` con `select_for_update()`, ordenados por `id` ascendente.
- Las penalizaciones y los procesos batch (`materialize_no_shows`, `void_strike`) bloquean `User` con `select_for_update()`.
- `accounts.services.request_email_otp` ya bloquea `User` para no superar `OTP_MAX_SENDS_PER_15MIN`.

En producción, Django se conecta a **Neon PostgreSQL 16** por la cadena **`-pooler`**, que es **PgBouncer en modo transacción**. En ese modo, cada transacción se asigna a una conexión de servidor del pool y la suelta al terminar. Antes de construir los módulos de ventas había que demostrar tres cosas:

1. `transaction.atomic()` + `select_for_update()` serializan de verdad a dos clientes concurrentes a través del pooler.
2. No aparecen errores propios de PgBouncer: sentencias preparadas, cursores inexistentes ni conexión perdida dentro de la transacción. Tampoco deadlocks.
3. La configuración congelada en el blueprint es la que realmente usa `config.settings.production`.

## 2. Configuración confirmada

| Elemento | Valor observado | Origen |
| :--- | :--- | :--- |
| Host | `ep-p****-pooler.c-16.us-east-1.aws.neon.tech` (enmascarado) | `DATABASE_URL` en producción |
| Servidor | PostgreSQL 16.16 (`96fad2e`) | `SHOW server_version` |
| `DISABLE_SERVER_SIDE_CURSORS` | `True` | `config/settings/production.py` |
| `CONN_MAX_AGE` | `0` | `dj_database_url.parse(..., conn_max_age=0)` |
| `sslmode` | `require` | `dj_database_url.parse(..., ssl_require=True)` |
| Driver | `psycopg` 3.3.9 con Django 5.2.19, binding del lado del cliente (por defecto en Django) | Versiones instaladas en `backend/.venv` (`requirements/` fija `psycopg[binary]>=3.2,<4.0`) |

Django usa por defecto el binding del lado del cliente con psycopg 3, porque `OPTIONS["server_side_binding"]` no está activado. Por eso no se crean sentencias preparadas con nombre, que en modo transacción de PgBouncer podrían caer en otra conexión de servidor.

## 3. Procedimiento

El comando `neon_lock_spike` hace lo siguiente:

1. **Guardas sin conexión:** exige motor PostgreSQL, host con `-pooler`, `DISABLE_SERVER_SIDE_CURSORS = True` y `CONN_MAX_AGE = 0`. Si algo no se cumple, se detiene sin abrir ninguna conexión. Nunca imprime URL, usuario, contraseña ni nombre de la base, solo el host enmascarado.
2. **Tabla desechable:** crea `spike_neon_lock(id, counter)` con un modelo de tiempo de ejecución, fuera de `INSTALLED_APPS` y sin migraciones. No toca ninguna tabla de la app.
3. **Dos hilos simultáneos:** arrancan juntos con una `threading.Barrier`, cada uno con su propia conexión. Cada hilo:
   - ejecuta `transaction.atomic()` y luego `SELECT pg_backend_pid()`;
   - toma el lock con `SpikeNeonLock.objects.select_for_update().get(pk=1)`;
   - retiene el lock 2 s;
   - hace `counter += 1`, `save()` y commit.
4. **Cursores:** recorre `.iterator(chunk_size=1)` en autocommit. Con cursores de servidor activos, ese caso usaría un cursor `WITH HOLD`, que se rompe al pasar por PgBouncer.
5. **Limpieza:** `DROP TABLE IF EXISTS spike_neon_lock` en `finally`. Después, en una conexión nueva, verifica con una consulta de solo lectura (`to_regclass`) que la tabla ya no existe.

### 3.1 Comando ejecutado

Se corrió una sola vez desde `C:\dev\u-trade\backend`, en PowerShell, con `config.settings.production`. La cadena del pooler se lee de **`DATABASE_URL_POOLER` en `backend/.env`** y se copia a `$env:DATABASE_URL` sin imprimirla. `DATABASE_URL` de `.env`, la conexión directa, no se usa. Los secretos que exige `production.py`, más `EMAIL_FROM`, `ALLOWED_HOSTS` y `CSRF_TRUSTED_ORIGINS`, reciben valores ficticios que el comando no usa. Todas las variables se borran en un `finally`.

```powershell
# Resumen; el bloque completo valida la existencia de .env y restaura las variables previas.
$env:DATABASE_URL           = <valor de DATABASE_URL_POOLER leído de backend/.env>
$env:DJANGO_SETTINGS_MODULE = 'config.settings.production'
$env:SECRET_KEY = 'spike-dummy-...'; $env:INTERNAL_PROXY_SECRET = 'spike-dummy'
$env:CRON_SECRET = 'spike-dummy'; $env:OTP_SIGNING_SECRET = 'spike-dummy'
$env:RESEND_API_KEY = 'spike-dummy'; $env:PYTHONIOENCODING = 'utf-8'
$env:EMAIL_FROM = 'spike-dummy@example.invalid'; $env:ALLOWED_HOSTS = 'localhost'
$env:CSRF_TRUSTED_ORIGINS = 'https://spike-dummy.invalid'
.\.venv\Scripts\python.exe manage.py neon_lock_spike      # hold por defecto: 2 s
```

Antes se validó el comando contra el PostgreSQL 16 local de tests (`--local-test`, servicio `postgres-test`) y con `apps/core/tests/test_neon_lock_spike.py`.

## 4. Resultados observados

### 4.1 Neon pooler, ejecución del equipo, 2026-11-29

| Hilo | `pg_backend_pid` | Inicio (ms) | Lock adquirido (ms) | Liberado tras commit (ms) | Error |
| :---: | :---: | ---: | ---: | ---: | :---: |
| B | 1715 | 0.0 | 922.0 | 3094.0 | — |
| A | 1720 | 0.0 | 3094.0 | 5282.0 | — |

- **Espera del 2.º hilo por el lock:** 3094 ms. Esos 3094 ms suman los 922 ms que tardó B en tomar el lock y los 2172 ms que lo retuvo: 2000 ms de espera más unos 172 ms de `UPDATE` + `COMMIT`.
- **Serialización real:** sí. A obtuvo el lock en el mismo milisegundo en que B terminó su commit.
- **Backends distintos** (1715 y 1720): cada transacción quedó fija a su propia conexión de servidor del pool durante toda su duración.
- **Contador final:** 2, el esperado. No se perdió ninguna actualización.
- **`.iterator()` en autocommit:** `[1, 2]`, sin `cursor does not exist`.
- **Tabla `spike_neon_lock` eliminada:** sí, verificado con una consulta de solo lectura.
- **Resultado:** `PASS`, código de salida 0. Sin errores de PgBouncer ni deadlocks.

### 4.2 Referencia: PostgreSQL 16 local (`postgres-test`)

| Hilo | Lock adquirido (ms) | Liberado (ms) |
| :---: | ---: | ---: |
| A | 47.0 | 2047.0 |
| B | 2047.0 | 4047.0 |

## 5. Decisión

1. **Se mantiene la arquitectura del blueprint:** Neon `-pooler` (PgBouncer en modo transacción), `DISABLE_SERVER_SIDE_CURSORS = True` y `CONN_MAX_AGE = 0`. `transaction.atomic()` + `select_for_update()` es un mecanismo válido para la concurrencia de reservas, stock y penalizaciones.
2. Todo bloqueo de fila debe vivir **dentro** de `transaction.atomic()` en `services.py`, como ya exige la Regla 1. En modo transacción, un lock fuera de una transacción explícita no tiene ningún efecto útil.

## 6. Consecuencias y siguientes pasos

- **Latencia de la primera consulta:** el primer lock tardó **922 ms**, frente a 47 ms en local. En su mayoría es el costo de abrir una conexión TLS nueva hacia el pooler en cada petición, consecuencia directa de `CONN_MAX_AGE = 0`. El resto son los viajes de ida y vuelta de `BEGIN`, `pg_backend_pid` y `SELECT ... FOR UPDATE`. La medición se hizo desde la máquina del equipo y no desde la región del backend. **Conviene medir esa latencia cuando el backend esté desplegado en Render Free**, el hosting oficial congelado para el MVP. El servicio de Render se creará en la región **Virginia (US East)**, la misma de Neon `us-east-1`, para reducir la latencia de la conexión TLS observada (922 ms). Si en esa misma región sigue siendo alta, se evaluará `CONN_MAX_AGE > 0` con `CONN_HEALTH_CHECKS = True`, compatible con el pooler en modo transacción. Cualquier cambio de ese tipo requiere aprobación del equipo y actualizar el blueprint.
- **Cada `UPDATE` + `COMMIT` añadió unos 170 ms** desde la máquina local. Las transacciones con locks deben ser cortas: sin llamadas de red, correos ni esperas dentro de ellas. Eso refuerza la Regla 3: efectos externos solo en `transaction.on_commit()`.
- **Restricciones del modo transacción de PgBouncer:**
  - no usar estado de sesión que deba sobrevivir a la transacción (`SET` fuera de `atomic`, advisory locks de sesión, `LISTEN/NOTIFY`, tablas temporales entre peticiones);
  - no activar `server_side_binding`;
  - no volver a habilitar los cursores de servidor.
- **Orden de bloqueo:** el spike bloquea una sola fila. La prevención de deadlocks con varias filas sigue dependiendo del orden por `id` ascendente de la Regla 4, y se probará con `TransactionTestCase` e hilos sobre PostgreSQL 16 en cada módulo.
- **El comando `neon_lock_spike` se queda, de forma temporal.**
  - **Por qué:** la medición pendiente desde Render requiere repetir exactamente esta prueba desde el contenedor desplegado, con la misma configuración. Tener el comando versionado garantiza que se mide lo mismo.
  - **Por qué es seguro mantenerlo:** no forma parte de ningún endpoint, no crea migraciones y se niega a conectar si la configuración no es la del pooler. Además, `--local-test` solo acepta hosts locales, y su test corre contra `postgres-test` en unos 0.5 s.
  - **Cuándo se borra:** junto con su test, en la rama que registre la medición desde Render en este ADR.

## 7. Historial de cambios

| Fecha | Cambio | Motivo |
| :--- | :--- | :--- |
| 2026-11-29 | Versión inicial, aceptada tras el spike contra Neon `-pooler`. | Validar `select_for_update()` a través de PgBouncer en modo transacción. |
| 2026-11-29 | El destino del backend cambia de Cloud Run a Render Free, región Virginia (US East). La medición pendiente pasa a hacerse desde Render. | Render Free es el hosting oficial congelado para el MVP. Usar la misma región que Neon `us-east-1` reduce la latencia TLS observada (922 ms). |
