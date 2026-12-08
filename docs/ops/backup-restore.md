# Runbook de Backup & Restore — U-Trade

**Alcance:** respaldo diario cifrado de la base de producción (Neon, PostgreSQL 16) a Cloudflare R2 y restauración ante desastre.
**Workflow:** [`.github/workflows/daily-backup.yml`](../../.github/workflows/daily-backup.yml).
**Base legal:** [Política de Privacidad §8](../legal/privacidad.md): copia diaria **cifrada** con **retención de 14 días**; si se restaura, se **vuelven a aplicar las anonimizaciones**.

> ⚠️ Este documento solo contiene **nombres** de secretos y comandos. Nunca pegues valores reales en el repositorio, en issues, en capturas ni en chats.

---

## 1. Objetivos

| Métrica | Valor | Cómo se cumple |
|---|---|---|
| **RPO** (pérdida máxima de datos) | **≤ 24 h** | Backup diario a las 08:00 UTC (03:00 Ecuador) + backup manual antes de cada release |
| **RTO** (tiempo de recuperación estimado) | **≈ 60 min** | Descarga y descifrado ~5 min · `pg_restore` < 10 min (el dump actual pesa KB) · cambio de `DATABASE_URL` en Render y redeploy ~15 min · validación y smoke test ~15 min · margen ~15 min |
| **Retención** | **Exactamente 14 días** | Regla de ciclo de vida de R2 sobre `postgres/` (§4) |

**Primero, Neon:** para errores recientes (borrado accidental, migración fallida), la opción más rápida es la restauración nativa de Neon (*Restore* / crear una rama desde un instante pasado) **dentro de la ventana de historial de tu plan** (revísala en el panel de Neon). El respaldo de R2 sirve para lo que Neon ya no cubre: incidentes fuera de esa ventana, pérdida del proyecto o de la cuenta, o corrupción que no se detectó a tiempo.

## 2. Cómo funciona el respaldo

```
pg_dump 16 (conexión directa) ──► validación en claro ──► age (clave pública) ──► sha256 ──► R2 postgres/
   --format=custom --compress=9      test -s                 el dump en claro          del .age     utrade-<TS>.dump.age
   --no-owner --no-privileges        pg_restore --list       se borra con shred                     utrade-<TS>.dump.age.sha256
                                     contiene accounts_user
```

- **Archivo:** `utrade-<YYYYMMDDTHHMMSSZ>.dump.age` (timestamp en UTC, tomado justo antes de `pg_dump`) y su `.sha256`, que es el hash del archivo **cifrado**.
- **Programación:** `0 8 * * *` UTC (03:00 en Ecuador) y `workflow_dispatch`. El cron solo corre desde la **rama por defecto** del repositorio.
- **Cifrado:** `age -r <clave pública>`. El runner nunca tiene la clave privada, así que un runner comprometido no puede descifrar respaldos antiguos.
- **Cero secretos en logs:** sin `set -x` ni `echo` de URLs; los hosts derivados se enmascaran con `::add-mask::`; las credenciales solo viajan como variables de entorno de cada paso.
- **Falla con `::error::` si:**
  - falta un secreto;
  - `BACKUP_DATABASE_URL` apunta al pooler (`-pooler`): pg_dump no funciona bien a través de PgBouncer;
  - `pg_dump` no es 16.x;
  - el dump está vacío o ilegible;
  - el tamaño subido no coincide con el local.
- **Aviso (no bloquea):** si hay objetos de más de 15 días en `postgres/`, señal de que la regla de 14 días no está activa.

## 3. Secretos de GitHub Actions

*Settings → Secrets and variables → Actions*

| Secreto | Qué es | Formato |
|---|---|---|
| `BACKUP_DATABASE_URL` | Conexión **directa** a la rama de producción de Neon (no la del pooler) | `postgresql://<rol>:<pass>@ep-xxxx.<región>.aws.neon.tech/<db>?sslmode=require` (sin `-pooler` en el host) |
| `BACKUP_AGE_RECIPIENT` | Clave **pública** de age | `age1…` |
| `R2_ENDPOINT` | Endpoint S3 de la cuenta de Cloudflare | `https://<account_id>.r2.cloudflarestorage.com` |
| `R2_BUCKET` | Bucket de respaldos | `u-trade-backups-prod` |
| `R2_ACCESS_KEY_ID` | ID del token de R2 (Object Read & Write, solo ese bucket) | — |
| `R2_SECRET_ACCESS_KEY` | Clave secreta del token de R2 | — |

**Recomendado:** usa en `BACKUP_DATABASE_URL` un rol de **solo lectura** dedicado al backup (`GRANT pg_read_all_data TO utrade_backup;`), no el rol dueño de la base.

### 3.1 Equivalencia con `docs/ops/backups-r2-setup.md`

La guía de preparación [`docs/ops/backups-r2-setup.md`](backups-r2-setup.md) ya está alineada con `daily-backup.yml` y ambos documentos usan los mismos 6 secretos, formato y retención. La tabla siguiente se conserva como referencia histórica frente a la versión inicial de Semana 1 (en todos los casos **mandan los del workflow**):

| En `backups-r2-setup.md` | En `daily-backup.yml` | Diferencia |
|---|---|---|
| `PROD_DATABASE_URL` | `BACKUP_DATABASE_URL` | Debe ser la conexión **directa** (sin `-pooler`); se recomienda un rol de solo lectura |
| `BACKUP_ENCRYPTION_KEY` (frase de contraseña) | `BACKUP_AGE_RECIPIENT` | Clave **pública** `age1…`. El modo frase (`age -p`) pide la clave por TTY y no funciona en CI. La identidad privada **no** va a GitHub (§5) |
| `R2_ACCOUNT_ID` | `R2_ENDPOINT` | URL completa: `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` |
| — | `R2_BUCKET` | Nuevo: `u-trade-backups-prod` |
| `R2_ACCESS_KEY_ID` | `R2_ACCESS_KEY_ID` | Igual |
| `R2_SECRET_ACCESS_KEY` | `R2_SECRET_ACCESS_KEY` | Igual |
| Archivo `scheduled-maintenance.yml` | Archivo `daily-backup.yml` | Workflow propio, para no correr cada 15 min |
| `0 3 * * *` (03:00 UTC) | `0 8 * * *` (08:00 UTC = 03:00 Ecuador) | Hora de menor uso local |
| `postgres/backup_<fecha>.dump.age` | `postgres/utrade-<TS>.dump.age` + `.sha256` | Timestamp UTC completo y hash publicado |

## 4. Retención: 14 días exactos

La regla vive en R2, no en el workflow: el token del workflow (Object Read & Write) no puede crear reglas.

1. Cloudflare → **R2** → `u-trade-backups-prod` → **Settings** → **Object lifecycle rules** → **Add rule**.
2. Nombre `delete-backups-after-14-days`, prefijo **`postgres/`**, acción **Delete objects** a los **14 días**.
3. Verifica que la regla quede activa.

R2 aplica la regla de forma asíncrona. Por eso el workflow solo avisa cuando encuentra objetos de **más de 15 días**. Verificación manual:

```bash
aws s3 ls "s3://u-trade-backups-prod/postgres/" --endpoint-url "$R2_ENDPOINT"
# No debería haber objetos con fecha anterior a hoy - 14 días.
```

## 5. Claves de cifrado (age)

Se genera **una vez**, en un equipo de confianza:

```bash
age-keygen -o utrade-backup-identity.txt
# Imprime "Public key: age1..." → ese valor es el secreto BACKUP_AGE_RECIPIENT.
```

- `utrade-backup-identity.txt` (empieza por `AGE-SECRET-KEY-1…`) es la **identidad privada**. Va al gestor de contraseñas del equipo **y** a una segunda ubicación segura acordada. **Nunca** va a GitHub, al repositorio ni a un chat.
- ⚠️ Si se pierde la identidad, **ningún respaldo se puede descifrar**. Si se filtra, hay que rotarla.
- **Rotación:**
  1. Genera un par nuevo.
  2. Actualiza `BACKUP_AGE_RECIPIENT`.
  3. Conserva la identidad **anterior** 14 días más: los respaldos de esos días siguen cifrados con ella.
  4. Pasado ese plazo, destrúyela.
- **Instalar age:** Linux `sudo apt-get install age` · macOS `brew install age` · Windows `winget install --id FiloSottile.age` (o el binario de <https://github.com/FiloSottile/age/releases>).

## 6. Backup manual (antes de cada deploy o release)

- **GitHub:** *Actions* → **Daily backup** → **Run workflow** (sobre la rama por defecto).
- **CLI:**
  ```bash
  gh workflow run daily-backup.yml
  gh run watch "$(gh run list --workflow daily-backup.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
  ```
- Confirma en el *summary* del run el nombre del archivo y su SHA-256, y anótalos en el registro del release.

## 7. Restauración

> **Nunca restaures sobre la base de producción en uso.** Restaura en una **base nueva** (rama nueva de Neon o PG16 local), valida, y solo entonces cambia `DATABASE_URL` en Render.

Necesitas: credenciales de R2 de solo lectura (o las del workflow), la identidad age, Docker y el AWS CLI. No hace falta instalar PostgreSQL: los comandos usan la imagen `postgres:16`.

### 7.1 Descargar el respaldo

Elige el archivo más reciente previo al incidente.

**bash**
```bash
export R2_ENDPOINT="https://<account_id>.r2.cloudflarestorage.com"
export AWS_DEFAULT_REGION=auto AWS_EC2_METADATA_DISABLED=true
read -rp "R2 access key id: " AWS_ACCESS_KEY_ID; export AWS_ACCESS_KEY_ID
read -rsp "R2 secret access key: " AWS_SECRET_ACCESS_KEY; echo; export AWS_SECRET_ACCESS_KEY

aws s3 ls "s3://u-trade-backups-prod/postgres/" --endpoint-url "$R2_ENDPOINT"
F="utrade-YYYYMMDDTHHMMSSZ.dump.age"          # el elegido
aws s3 cp "s3://u-trade-backups-prod/postgres/$F" . --endpoint-url "$R2_ENDPOINT"
aws s3 cp "s3://u-trade-backups-prod/postgres/$F.sha256" . --endpoint-url "$R2_ENDPOINT"
```

**PowerShell (5.1+)**
```powershell
$env:R2_ENDPOINT = "https://<account_id>.r2.cloudflarestorage.com"
$env:AWS_DEFAULT_REGION = "auto"; $env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_ACCESS_KEY_ID = Read-Host "R2 access key id"
$s = Read-Host "R2 secret access key" -AsSecureString
$env:AWS_SECRET_ACCESS_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))

aws s3 ls "s3://u-trade-backups-prod/postgres/" --endpoint-url $env:R2_ENDPOINT
$F = "utrade-YYYYMMDDTHHMMSSZ.dump.age"
aws s3 cp "s3://u-trade-backups-prod/postgres/$F" . --endpoint-url $env:R2_ENDPOINT
aws s3 cp "s3://u-trade-backups-prod/postgres/$F.sha256" . --endpoint-url $env:R2_ENDPOINT
```

### 7.2 Verificar el SHA-256 (antes de descifrar)

**bash**
```bash
sha256sum --check "$F.sha256"        # debe decir: OK
```

**PowerShell**
```powershell
$expected = (Get-Content "$F.sha256").Split(" ")[0].Trim().ToLower()
$actual = (Get-FileHash $F -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $expected) { throw "SHA-256 no coincide: archivo corrupto o alterado" } else { "SHA-256 OK" }
```

### 7.3 Descifrar

```bash
age --decrypt --identity /ruta/segura/utrade-backup-identity.txt --output utrade.dump "$F"
```
```powershell
age --decrypt --identity C:\ruta\segura\utrade-backup-identity.txt --output utrade.dump $F
```

`utrade.dump` contiene **datos personales en claro**. Trabaja en una carpeta privada y bórralo al terminar (§7.7).

### 7.4a Restaurar en PostgreSQL 16 local (Docker)

Úsalo para inspeccionar, para simulacros o como paso previo a Neon. Funciona igual en bash y PowerShell: se copia el archivo con `docker cp` porque el pipe de PowerShell 5.1 corrompe binarios. En Git Bash, antepón `MSYS_NO_PATHCONV=1` para que no reescriba `/tmp`.

```bash
docker run -d --name utrade-restore -e POSTGRES_PASSWORD=restore -e POSTGRES_DB=utrade_restore -p 5434:5432 postgres:16
docker exec utrade-restore pg_isready -U postgres        # repetir hasta "accepting connections"
docker cp utrade.dump utrade-restore:/tmp/utrade.dump
docker exec utrade-restore pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error -U postgres -d utrade_restore /tmp/utrade.dump
```

### 7.4b Restaurar en una rama nueva de Neon

1. Neon → **Branches** → **Create branch** (p. ej. `restore-YYYYMMDD`). En esa rama, crea una **base vacía** (p. ej. `utrade_restore`) para que no queden objetos sueltos que no estén en el dump.
2. Copia la cadena de conexión **directa** (sin `-pooler`) de esa base.
3. Restaura con la imagen `postgres:16`. La URL viaja por variable de entorno, no en la línea de comandos.

**bash**
```bash
read -rsp "URL directa de la base de restauración: " RESTORE_DATABASE_URL; echo; export RESTORE_DATABASE_URL
docker run --rm -e RESTORE_DATABASE_URL -v "$PWD:/w" postgres:16 \
  sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$RESTORE_DATABASE_URL" /w/utrade.dump'
```

**PowerShell**
```powershell
$s = Read-Host "URL directa de la base de restauración" -AsSecureString
$env:RESTORE_DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
docker run --rm -e RESTORE_DATABASE_URL -v "${PWD}:/w" postgres:16 `
  sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$RESTORE_DATABASE_URL" /w/utrade.dump'
```

`--clean --if-exists` hace que la restauración sea repetible sobre la misma base; `--no-owner --no-privileges` deja los objetos a nombre del rol que restaura.

### 7.5 Validar la base restaurada

Ejecuta este SQL en la base restaurada:
- **Local:** guárdalo como `validate.sql`, cópialo con `docker cp validate.sql utrade-restore:/tmp/` y corre `docker exec utrade-restore psql -U postgres -d utrade_restore -At -F ' | ' -f /tmp/validate.sql`.
- **Neon:** usa el SQL Editor de la rama.

```sql
-- Conteos por tabla (compáralos con los de producción si sigue disponible, o con el último registro)
SELECT 'accounts_user' AS check, count(*)::text FROM accounts_user
UNION ALL SELECT 'sellers_sellerprofile', count(*)::text FROM sellers_sellerprofile
UNION ALL SELECT 'sales_scheduledsale', count(*)::text FROM sales_scheduledsale
UNION ALL SELECT 'sales_saleitem', count(*)::text FROM sales_saleitem
UNION ALL SELECT 'reservations_reservation', count(*)::text FROM reservations_reservation
UNION ALL SELECT 'reservations_reservationitem', count(*)::text FROM reservations_reservationitem
UNION ALL SELECT 'penalties_userpenaltystrike', count(*)::text FROM penalties_userpenaltystrike
UNION ALL SELECT 'penalties_usersuspension', count(*)::text FROM penalties_usersuspension
UNION ALL SELECT 'penalties_noshowdispute', count(*)::text FROM penalties_noshowdispute
UNION ALL SELECT 'reviews_review', count(*)::text FROM reviews_review
UNION ALL SELECT 'core_auditlog', count(*)::text FROM core_auditlog
UNION ALL SELECT 'django_migrations', count(*)::text FROM django_migrations
-- Integridad: todas deben dar 0
UNION ALL SELECT 'orphan_reservation_buyer', count(*)::text FROM reservations_reservation r
  LEFT JOIN accounts_user u ON u.id = r.buyer_id WHERE u.id IS NULL
UNION ALL SELECT 'orphan_reservation_sale', count(*)::text FROM reservations_reservation r
  LEFT JOIN sales_scheduledsale s ON s.id = r.sale_id WHERE s.id IS NULL
UNION ALL SELECT 'orphan_saleitem_sale', count(*)::text FROM sales_saleitem i
  LEFT JOIN sales_scheduledsale s ON s.id = i.sale_id WHERE s.id IS NULL
UNION ALL SELECT 'orphan_strike_user', count(*)::text FROM penalties_userpenaltystrike k
  LEFT JOIN accounts_user u ON u.id = k.user_id WHERE u.id IS NULL
UNION ALL SELECT 'strike_reservation_not_no_show', count(*)::text FROM penalties_userpenaltystrike k
  JOIN reservations_reservation r ON r.id = k.reservation_id WHERE r.status <> 'NO_SHOW'
UNION ALL SELECT 'review_reservation_not_delivered', count(*)::text FROM reviews_review v
  JOIN reservations_reservation r ON r.id = v.reservation_id WHERE r.status <> 'DELIVERED'
UNION ALL SELECT 'saleitem_bad_stock', count(*)::text FROM sales_saleitem
  WHERE available_stock < 0 OR available_stock > initial_stock
UNION ALL SELECT 'invalid_constraints', count(*)::text FROM pg_constraint WHERE NOT convalidated
-- Huellas de contenido: deben coincidir con las de la base de origen si se puede consultar
UNION ALL SELECT 'md5_users', md5(string_agg(id::text || email || coalesce(full_name, ''), ',' ORDER BY id)) FROM accounts_user
UNION ALL SELECT 'md5_reservations', md5(string_agg(id::text || status || public_code, ',' ORDER BY id)) FROM reservations_reservation
UNION ALL SELECT 'md5_strikes', md5(string_agg(id::text || reservation_id::text, ',' ORDER BY id)) FROM penalties_userpenaltystrike
UNION ALL SELECT 'md5_reviews', md5(string_agg(id::text || rating::text, ',' ORDER BY id)) FROM reviews_review
UNION ALL SELECT 'anonymized_users', count(*)::text FROM accounts_user WHERE email LIKE '%@anon.utrade.local';
```

Además, comprueba que el esquema esté al día. Todas las migraciones deben aparecer `[X]` y ninguna `[ ]`:
```bash
cd backend
# Local (Docker): settings de test con la base restaurada (test.py rechaza hosts de Neon)
DJANGO_SETTINGS_MODULE=config.settings.test TEST_DATABASE_URL=postgres://postgres:restore@localhost:5434/utrade_restore \
  python manage.py showmigrations --plan
```
En Neon, usa los settings de producción con `DATABASE_URL` apuntando a la rama restaurada (§7.6).

### 7.6 Re-aplicar anonimizaciones (Política §8)

El respaldo puede contener usuarios que **solicitaron la eliminación después** de la fecha del dump. Antes de poner la base restaurada en servicio, hay que volver a anonimizarlos.

**Entorno del shell de Django contra Neon** (desde `backend/`):
- `DJANGO_SETTINGS_MODULE=config.settings.production`, con todos los secretos obligatorios en el entorno y `DATABASE_URL` apuntando a la base correspondiente.
- `EMAIL_PROVIDER=console` y **sin** `SENTRY_DSN`: con los settings de producción, `console` intenta SMTP local, falla y `EmailService` se traga el error, así que no sale ningún correo.
- En local (Docker), usa `config.settings.test` con `TEST_DATABASE_URL`.

**Paso 1. Exportar desde la base actual** (solo lectura, si sigue disponible). `DUMP_TS` es el timestamp del nombre del archivo (`utrade-<TS>.dump.age`): se toma justo antes de `pg_dump`, así que es un límite conservador.

```bash
DATABASE_URL="<base actual>" python manage.py shell -c "
from datetime import UTC, datetime
from apps.core.models import AuditLog
DUMP_TS = datetime.strptime('YYYYMMDDTHHMMSSZ', '%Y%m%dT%H%M%SZ').replace(tzinfo=UTC)
ids = AuditLog.objects.filter(action='USER_ANONYMIZED', created_at__gt=DUMP_TS).values_list('entity_id', flat=True)
open('anonymized_ids.txt', 'w').write('\n'.join(str(i) for i in ids))
print(len(ids), 'id(s) exportados')"
```

El archivo solo contiene UUIDs, sin datos personales. Si la base actual **no** está disponible, reconstruye la lista desde el registro de solicitudes de derechos (canal de la Política §9) y obtén los UUID en la base restaurada buscando por correo.

**Paso 2. Re-aplicar en la base restaurada.** Es idempotente: puede ejecutarse varias veces.

```bash
DATABASE_URL="<base restaurada>" EMAIL_PROVIDER=console python manage.py shell -c "
from apps.accounts.models import User
from apps.accounts.services import anonymize_user_account
ids = [line.strip() for line in open('anonymized_ids.txt') if line.strip()]
for uid in ids:
    user = User.objects.filter(pk=uid).first()
    if user is None:
        print(uid, 'no existe en el respaldo (creado después del dump)'); continue
    if user.email.endswith('@anon.utrade.local'):
        print(uid, 'ya anonimizado'); continue
    try:
        anonymize_user_account(user); print(uid, 'RE-ANONIMIZADO')
    except Exception as exc:
        print(uid, 'PENDIENTE (resolver a mano):', type(exc).__name__)"
```

- `anonymize_user_account` (`apps/accounts/services.py`) también cancela las reservas abiertas del usuario y registra un nuevo `USER_ANONYMIZED` en el AuditLog de la base restaurada.
- Si un vendedor tiene ventas activas, la función se niega. Resuélvelo a mano desde el admin (cancelar la venta) y repite el paso 2.
- Borra `anonymized_ids.txt` al terminar.

### 7.7 Puesta en servicio y limpieza

1. Render → servicio backend → **Environment** → cambia `DATABASE_URL` por la URL **pooler** de la rama restaurada (la app usa el pooler; el backup, la directa) → **Save** y redeploy.
2. Corre el smoke test de [`docs/qa/smoke-test-produccion.md`](../qa/smoke-test-produccion.md).
3. Lanza un **backup manual** (§6) de la nueva base.
4. Apunta `BACKUP_DATABASE_URL` a la conexión directa de la nueva rama de producción.
5. Borra los archivos locales:
   - **bash:** `shred -u utrade.dump "$F" "$F.sha256"`
   - **PowerShell:** `Remove-Item utrade.dump, $F, "$F.sha256"`

   Elimina también el contenedor: `docker rm -f utrade-restore`.
6. Registra el incidente: fecha, archivo usado, SHA-256, conteos, ids re-anonimizados (solo UUID) y responsable.

## 8. Evidencia: ciclo real en `postgres-test`

Prueba del 2026-12-05 (UTC) en el contenedor local `postgres-test` (PG16, tmpfs), con **datos 100% sintéticos** (`@example.test`). Nunca se tocaron Neon ni R2.

| Componente | Versión |
|---|---|
| Servidor PostgreSQL | 16.16 (Debian 16.16-1.pgdg13+1) |
| `pg_dump` / `pg_restore` | 16.16 (Debian 16.16-1.pgdg13+1) |
| age (contenedor `alpine:3.20` desechable) | 1.2.1 |

**Procedimiento:**
1. `migrate` en una base temporal `utrade_backup_src` y semilla por ORM. Los NO_SHOW, strikes y suspensiones los generó `materialize_no_shows()` real: 4 materializados, 4 strikes, 2 suspensiones.
2. `pg_dump` con los mismos flags del workflow. Validación: `test -s`, `pg_restore --list` (188 entradas, incluye `TABLE DATA public accounts_user`) y sha256.
3. Cifrado con una clave age desechable generada para la prueba; sha256 del `.age` verificado con `sha256sum --check`; descifrado con la identidad.
4. `pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error` del dump **descifrado** en `utrade_backup_restore`, dos veces sobre la misma base para probar que es repetible.
5. Validación de §7.5 en ambas bases. Al final se borraron las dos bases, las claves y los archivos.

| Archivo | Tamaño | SHA-256 |
|---|---|---|
| `utrade-20261205T023139Z.dump` (en claro) | 91 568 B | `6abeeaad326abaa15f9643b320fdc5ba20e37a2c1dbd25be2ebd2116791ce6f8` |
| `utrade-20261205T023139Z.dump.age` (cifrado) | 91 784 B | `ed73185683815e1e3982f55eb17aa4c63c258f545e4efb3cac10571a22b3fe33` |
| Dump descifrado | 91 568 B | `6abeeaad326abaa15f9643b320fdc5ba20e37a2c1dbd25be2ebd2116791ce6f8` (= original) |

| Verificación | Origen | Restaurada |
|---|---:|---:|
| accounts_user | 8 | 8 |
| sellers_sellerprofile | 2 | 2 |
| sales_scheduledsale | 4 | 4 |
| sales_saleitem | 8 | 8 |
| reservations_reservation | 12 | 12 |
| reservations_reservationitem | 12 | 12 |
| penalties_userpenaltystrike | 4 | 4 |
| penalties_usersuspension | 2 | 2 |
| penalties_noshowdispute | 1 | 1 |
| reviews_review | 4 | 4 |
| core_auditlog | 11 | 11 |
| django_migrations | 27 | 27 |
| Consultas de integridad (8) | 0 | 0 |
| md5_users | `20f6baf7…c49b2` | `20f6baf7…c49b2` |
| md5_reservations | `b7a318b7…0c817` | `b7a318b7…0c817` |
| md5_strikes | `ffc9f138…ebfcc750` | `ffc9f138…ebfcc750` |
| md5_reviews | `d1dee883…e591947` | `d1dee883…e591947` |
| anonymized_users | 1 | 1 |

- `diff` entre las dos salidas completas: **idénticas**, también tras la segunda restauración.
- `showmigrations` sobre la restaurada: 27 `[X]`, 0 `[ ]`.
- **§7.6 probado:** se anonimizó a un usuario en el origen **después** del dump. El paso 1 exportó 1 UUID. El paso 2 lo re-anonimizó en la restaurada, y una segunda pasada respondió "ya anonimizado". Resultado: 2 anonimizados y 0 filas con el correo original.

La parte de CI (pg_dump 16 desde Neon, subida a R2, `head-object`) se valida con la primera ejecución manual del workflow una vez cargados los secretos.
