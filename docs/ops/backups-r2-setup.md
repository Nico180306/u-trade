# Guía de Respaldos en Cloudflare R2 — U-Trade

**Responsable:** Integrante D (QA & Ops Lead)

**Alcance:** preparación de la infraestructura de respaldos (Semana 1). El workflow automatizado `scheduled-maintenance.yml` se implementa después, en la rama `feature/prod-hardening`.

> ⚠️ **Regla de oro:** en este repositorio solo se documentan los **nombres** de los secretos. **Nunca** se escriben sus valores reales (ni en archivos, ni en commits, ni en capturas de pantalla, ni en chats).

---

## 1. Qué vamos a lograr

| Elemento | Valor |
|---|---|
| Servicio | Cloudflare R2 (capa gratuita de 10 GB) |
| Bucket | `u-trade-backups-prod` |
| Contenido | Copia diaria **cifrada** de la base de datos PostgreSQL de producción (archivos `.dump.age`) |
| Carpeta dentro del bucket | `postgres/` |
| Frecuencia | Diaria, 03:00 UTC (GitHub Actions) |
| Retención | **14 días** (los archivos más antiguos se eliminan automáticamente) |
| Acceso | Token de API con permisos mínimos, solo sobre este bucket |

La retención de 14 días debe coincidir con lo que dice la Política de Privacidad (`docs/legal/privacidad.md`, sección 8).

## 2. Requisitos previos

- [ ] Acceso a la cuenta de Cloudflare del proyecto.
- [ ] R2 habilitado en la cuenta (Cloudflare puede pedir un método de pago solo como verificación; dentro de la capa gratuita no se cobra).
- [ ] Permisos de administrador sobre el repositorio de GitHub (para cargar secretos). Si no los tienes, pídele a Nico (Tech Lead) que los cargue o te los otorgue.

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
- [ ] Copiar también el **Account ID** (aparece en la página principal de R2).

### Paso 3. Configurar la retención de 14 días
- [ ] Entrar al bucket `u-trade-backups-prod` → pestaña **Settings**.
- [ ] Sección **Object lifecycle rules** → **Add rule**.
- [ ] Nombre: `delete-backups-after-14-days`.
- [ ] Prefijo: `postgres/` (o vacío para todo el bucket).
- [ ] Acción: **Delete objects** después de **14 días**.
- [ ] Guardar y verificar que la regla aparece activa.

### Paso 4. Generar la clave de cifrado de los respaldos
- [ ] Crear una frase de contraseña larga y aleatoria (mínimo 32 caracteres) con un gestor de contraseñas.
- [ ] Guardarla en el gestor **y en una segunda ubicación segura** (acordada con el equipo).
- [ ] ⚠️ Si esta clave se pierde, **los respaldos no se pueden restaurar**. Si se filtra, hay que rotarla.

### Paso 5. Cargar los secretos en GitHub Actions
- [ ] Repositorio → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
- [ ] Crear los 5 secretos de la sección 4, uno por uno, con el nombre exacto.
- [ ] Verificar que los 5 aparecen en la lista (GitHub nunca muestra sus valores).

### Paso 6. Verificación final
- [ ] El bucket `u-trade-backups-prod` existe y es privado.
- [ ] El token tiene permiso Read & Write solo sobre ese bucket.
- [ ] La regla de ciclo de vida de 14 días está activa.
- [ ] Los 5 secretos están cargados en GitHub.
- [ ] No se escribió ningún valor real en el repositorio (`git status` limpio de claves y de archivos `.env`).

## 4. Tabla de secretos para GitHub Actions

| Nombre del secreto | Qué es | De dónde sale | Quién lo carga |
|---|---|---|---|
| `PROD_DATABASE_URL` | Cadena de conexión a la base de datos de **producción** (Neon) de la que se hace el respaldo | Panel de Neon, rama de producción | Tech Lead / Backend |
| `BACKUP_ENCRYPTION_KEY` | Frase de contraseña con la que se cifran los respaldos (`age`) | Generada en el Paso 4 | Integrante D |
| `R2_ACCOUNT_ID` | Identificador de la cuenta de Cloudflare | Página principal de R2 | Integrante D |
| `R2_ACCESS_KEY_ID` | ID de la clave del token de API de R2 | Paso 2 | Integrante D |
| `R2_SECRET_ACCESS_KEY` | Clave secreta del token de API de R2 | Paso 2 (solo se muestra una vez) | Integrante D |

> Los **valores** viven únicamente en GitHub Secrets y en el gestor de contraseñas del equipo. Este documento nunca los contiene.

## 5. Datos que usa el workflow (referencia)

| Dato | Valor |
|---|---|
| Archivo del workflow | `.github/workflows/scheduled-maintenance.yml` (se crea en `feature/prod-hardening`) |
| Programación | `0 3 * * *` (diario, 03:00 UTC) y ejecución manual (`workflow_dispatch`) |
| Formato del respaldo | `pg_dump --format=custom`, cifrado con `age` → `backup_<fecha>.dump.age` |
| Ruta en el bucket | `postgres/backup_<fecha>.dump.age` |

## 6. Prueba de restauración (obligatoria antes de producción)

Un respaldo que nunca se probó no es un respaldo. Antes del piloto se debe hacer, y documentar en el informe final:

1. Descargar un archivo `.dump.age` desde `u-trade-backups-prod`.
2. Descifrarlo con `age` usando `BACKUP_ENCRYPTION_KEY`.
3. Restaurarlo en una base de datos local de aislamiento (nunca en producción):
   `pg_restore --clean --no-owner -d test_restore_db backup.dump`
4. Validar la integridad referencial (usuarios, ventas, reservas y strikes consistentes).
5. Registrar fecha, resultado y responsable.

## 7. Seguridad y rotación

- Si un secreto se filtra (por ejemplo, se pega por error en un chat), **rotarlo de inmediato**: crear un token nuevo en R2, actualizar el secreto en GitHub y eliminar el token anterior.
- Revisar periódicamente quién tiene acceso a la cuenta de Cloudflare y al repositorio.
- La rotación de los demás secretos operativos del sistema se documentará en `docs/runbook.md`.

## 8. Estado de esta guía

| Ítem | Estado |
|---|---|
| Guía documentada | ✅ |
| Bucket `u-trade-backups-prod` creado | ⬜ Pendiente |
| Token con permisos mínimos | ⬜ Pendiente |
| Regla de retención de 14 días | ⬜ Pendiente |
| Secretos cargados en GitHub | ⬜ Pendiente |
| Prueba de restauración | ⬜ Pendiente (`feature/prod-hardening`) |