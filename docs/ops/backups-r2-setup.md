# Guía de Respaldos en Cloudflare R2 — U-Trade

**Responsable:** Integrante D (QA & Ops Lead)

**Alcance:** preparación de la infraestructura de respaldos en Cloudflare R2, generación de claves `age` y carga de secretos para el workflow automatizado [`.github/workflows/daily-backup.yml`](../../.github/workflows/daily-backup.yml) (**Daily backup**). El procedimiento técnico completo de respaldo y restauración ante desastre está en [`docs/ops/backup-restore.md`](backup-restore.md).

> ⚠️ **Regla de oro:** en este repositorio solo se documentan los **nombres** de los secretos. **Nunca** se escriben sus valores reales (ni en archivos, ni en commits, ni en capturas de pantalla, ni en chats).

---

## 1. Qué vamos a lograr

| Elemento | Valor |
|---|---|
| Servicio | Cloudflare R2 (capa gratuita de 10 GB) |
| Bucket | `u-trade-backups-prod` |
| Contenido | Copia diaria **cifrada** con clave pública `age` de la base PostgreSQL 16 de producción (`utrade-<TS>.dump.age` + `.sha256`) |
| Carpeta (prefijo) dentro del bucket | `postgres/` |
| Workflow | **Daily backup** ([`.github/workflows/daily-backup.yml`](../../.github/workflows/daily-backup.yml)) |
| Frecuencia | Diaria, `08:00 UTC` (`03:00` Ecuador, cron `0 8 * * *`) + ejecución manual (`workflow_dispatch`) |
| Retención | **Exactamente 14 días** sobre `postgres/` (los archivos más antiguos se eliminan automáticamente por regla de ciclo de vida en R2) |
| Acceso | Token de API con permisos mínimos (`Object Read & Write`), solo sobre `u-trade-backups-prod` |

La retención exacta de 14 días y el cifrado coinciden con la Política de Privacidad ([`docs/legal/privacidad.md`](../legal/privacidad.md), sección 8).

## 2. Requisitos previos

- [ ] Acceso a la cuenta de Cloudflare del proyecto.
- [ ] R2 habilitado en la cuenta (Cloudflare puede pedir un método de pago solo como verificación; dentro de la capa gratuita no se cobra).
- [ ] Permisos de administrador sobre el repositorio de GitHub (para cargar secretos). Si no los tienes, pídele a Nico (Tech Lead) que los cargue o te los otorgue.
- [ ] `age` instalado en un equipo de confianza para generar el par de claves (`sudo apt-get install age`, `brew install age` o `winget install --id FiloSottile.age`).

## 3. Checklist paso a paso

### Paso 1. Crear el bucket
- [ ] Entrar al panel de Cloudflare → **R2 Object Storage**.
- [ ] Clic en **Create bucket**.
- [ ] Nombre: `u-trade-backups-prod` (exactamente así).
- [ ] Ubicación: dejar la sugerida automáticamente (o elegir una cercana al backend).
- [ ] Clase de almacenamiento: **Standard**.
- [ ] Confirmar la creación y verificar que el bucket aparece en la lista.
- [ ] Dejar el bucket **privado**: no activar acceso público ni dominio público.

### Paso 2. Crear el token de API con permisos mínimos
- [ ] En **R2 Object Storage** → **Manage API Tokens** (o *API* → *Manage API Tokens*) → **Create API token**.
- [ ] Nombre sugerido: `u-trade-backups-github-actions`.
- [ ] Permisos: **Object Read & Write** (lectura y escritura de objetos). No usar *Admin*.
- [ ] Alcance: **solo** el bucket `u-trade-backups-prod` (no "todos los buckets").
- [ ] TTL (vigencia): según política del equipo; si no hay una, dejar sin expiración y anotar fecha de rotación.
- [ ] Crear el token.
- [ ] **Copiar de inmediato** el *Access Key ID* y el *Secret Access Key* a un gestor de contraseñas. El *Secret Access Key* solo se muestra una vez.
- [ ] Anotar el **Account ID** (aparece en la página principal de R2) para construir `R2_ENDPOINT` con formato `https://<account_id>.r2.cloudflarestorage.com`.

### Paso 3. Configurar la retención exacta de 14 días sobre `postgres/`
- [ ] Entrar al bucket `u-trade-backups-prod` → pestaña **Settings**.
- [ ] Sección **Object lifecycle rules** → **Add rule**.
- [ ] Nombre: `delete-backups-after-14-days`.
- [ ] Prefijo: **`postgres/`** (obligatorio; el workflow verifica específicamente ese prefijo y emite aviso si encuentra objetos de más de 15 días).
- [ ] Acción: **Delete objects** después de **14 días**.
- [ ] Guardar y verificar que la regla aparece activa.

### Paso 4. Generar el par de claves `age` (clave pública para CI, identidad privada fuera de GitHub)
El workflow cifra con **clave pública** (`age --encrypt --recipient "$BACKUP_AGE_RECIPIENT"`), no con frase de contraseña (`age -p` requiere TTY y falla en CI; además, con clave pública un runner comprometido no puede descifrar respaldos existentes).

- [ ] En un equipo de confianza, ejecutar una sola vez:
  ```bash
  age-keygen -o utrade-backup-identity.txt
  ```
- [ ] Copiar el valor de `Public key: age1...` mostrado en consola: esa clave pública será el secreto `BACKUP_AGE_RECIPIENT` en GitHub Actions.
- [ ] Guardar el archivo `utrade-backup-identity.txt` (identidad privada `AGE-SECRET-KEY-1...`) en el gestor de contraseñas del equipo **y en una segunda ubicación segura** acordada.
- [ ] **Nunca** subir `utrade-backup-identity.txt` ni su contenido a GitHub (ni como secreto, ni en el repositorio, ni en un chat).
- [ ] ⚠️ Si se pierde la identidad privada, **ningún respaldo podrá descifrarse**. Si se filtra, rotarla siguiendo [`docs/ops/backup-restore.md`](backup-restore.md) (§5).

### Paso 5. Cargar los 6 secretos en GitHub Actions
- [ ] Repositorio → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
- [ ] Crear los **6 secretos** de la sección 4, uno por uno, con el nombre exacto.
- [ ] Confirmar que `BACKUP_DATABASE_URL` usa la conexión **directa** de Neon (sin `-pooler` en el host; el workflow rechaza URLs con `-pooler`).
- [ ] Verificar que los 6 secretos aparecen en la lista (GitHub nunca muestra sus valores).

### Paso 6. Verificación final
- [ ] El bucket `u-trade-backups-prod` existe y es privado.
- [ ] El token tiene permiso `Object Read & Write` solo sobre `u-trade-backups-prod`.
- [ ] La regla de ciclo de vida de **14 días** sobre `postgres/` está activa.
- [ ] La identidad privada `utrade-backup-identity.txt` está respaldada fuera de GitHub.
- [ ] Los **6 secretos** están cargados en GitHub Actions.
- [ ] No se escribió ningún valor real en el repositorio (`git status` limpio de claves y de archivos `.env`).

## 4. Tabla de secretos para GitHub Actions

| Nombre del secreto | Qué es | Formato / origen | Quién lo carga |
|---|---|---|---|
| `BACKUP_DATABASE_URL` | Conexión **directa** a la base de datos de producción en Neon (sin `-pooler`; recomendado un rol de solo lectura con `GRANT pg_read_all_data`) | `postgresql://<rol>:<pass>@ep-xxxx.<región>.aws.neon.tech/<db>?sslmode=require` (Panel de Neon, rama de producción) | Tech Lead / Backend |
| `BACKUP_AGE_RECIPIENT` | Clave **pública** de `age` para cifrar los dumps en CI | `age1...` (generada en el Paso 4; la identidad privada nunca va a GitHub) | Integrante D / Tech Lead |
| `R2_ENDPOINT` | Endpoint S3 completo de la cuenta de Cloudflare R2 | `https://<account_id>.r2.cloudflarestorage.com` (Paso 2) | Integrante D |
| `R2_BUCKET` | Nombre del bucket de respaldos | `u-trade-backups-prod` (Paso 1) | Integrante D |
| `R2_ACCESS_KEY_ID` | ID de la clave del token de API de R2 | Paso 2 | Integrante D |
| `R2_SECRET_ACCESS_KEY` | Clave secreta del token de API de R2 | Paso 2 (solo se muestra una vez) | Integrante D |

> Los **valores** viven únicamente en GitHub Secrets y en el gestor de contraseñas del equipo (y la identidad privada de `age` solo fuera de GitHub). Este documento nunca los contiene.

## 5. Datos que usa el workflow (referencia)

| Dato | Valor |
|---|---|
| Archivo y nombre del workflow | [`.github/workflows/daily-backup.yml`](../../.github/workflows/daily-backup.yml) (**Daily backup**) |
| Programación | `0 8 * * *` (diario, `08:00 UTC` = `03:00` Ecuador) y ejecución manual (`workflow_dispatch`) |
| Formato del respaldo | `pg_dump` 16 (`--format=custom --compress=9 --no-owner --no-privileges`), cifrado con `age --encrypt --recipient "$BACKUP_AGE_RECIPIENT"` → `utrade-<YYYYMMDDTHHMMSSZ>.dump.age` + `utrade-<YYYYMMDDTHHMMSSZ>.dump.age.sha256` |
| Ruta en el bucket | `postgres/utrade-<YYYYMMDDTHHMMSSZ>.dump.age` y `postgres/utrade-<YYYYMMDDTHHMMSSZ>.dump.age.sha256` |
| Retención | Exactamente **14 días** mediante regla de ciclo de vida en R2 sobre `postgres/` (el workflow emite `::warning::` si encuentra objetos con más de 15 días) |

## 6. Prueba de restauración (obligatoria antes de producción)

Un respaldo que nunca se probó no es un respaldo. El procedimiento detallado y los comandos verificados viven en [`docs/ops/backup-restore.md`](backup-restore.md) (§7 y §8):

1. Descargar un archivo `postgres/utrade-<TS>.dump.age` y su `.sha256` desde `u-trade-backups-prod`.
2. Verificar la integridad del archivo cifrado con `sha256sum --check` antes de descifrar.
3. Descifrarlo con `age --decrypt --identity /ruta/segura/utrade-backup-identity.txt --output utrade.dump <archivo>.dump.age`.
4. Restaurarlo en una base PostgreSQL 16 aislada (Docker local o rama nueva de Neon, nunca sobre producción en uso):
   `pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error`
5. Validar integridad referencial, conteos y huellas SQL (`backup-restore.md` §7.5), y re-aplicar anonimizaciones posteriores al dump (`backup-restore.md` §7.6, Política de Privacidad §8).
6. Registrar fecha, archivo usado, SHA-256, resultado y responsable.

## 7. Seguridad y rotación

- Si un token de R2 se filtra (por ejemplo, se pega por error en un chat), **rotarlo de inmediato**: crear un token nuevo en R2, actualizar `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` en GitHub y eliminar el token anterior.
- Para rotar el par de claves `age`, generar un par nuevo, actualizar `BACKUP_AGE_RECIPIENT` y conservar la identidad privada anterior durante **14 días** (mientras sigan vigentes los respaldos cifrados con ella) antes de destruirla.
- Revisar periódicamente quién tiene acceso a la cuenta de Cloudflare, a Neon y al repositorio.
- El procedimiento operativo completo de respaldo, restauración y anonimización post-restore está documentado en [`docs/ops/backup-restore.md`](backup-restore.md).

## 8. Estado de esta guía

| Ítem | Estado |
|---|---|
| Guía alineada con `daily-backup.yml` y `backup-restore.md` | ✅ |
| Workflow `daily-backup.yml` y runbook `backup-restore.md` implementados | ✅ |
| Ciclo local de dump/cifrado/restauración en PostgreSQL 16 validado (`backup-restore.md` §8) | ✅ |
| Bucket `u-trade-backups-prod` creado | ⬜ Pendiente |
| Token con permisos mínimos (`Object Read & Write` solo sobre el bucket) | ⬜ Pendiente |
| Regla de retención de 14 días sobre `postgres/` | ⬜ Pendiente |
| 6 secretos cargados en GitHub Actions | ⬜ Pendiente |
| Primera corrida manual de **Daily backup** (`workflow_dispatch`) validada contra Neon + R2 | ⬜ Pendiente |
