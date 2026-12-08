<!--
Título del PR en formato Conventional Commits.
Ejemplos: feat(sales): add atomic stock adjustment service
          docs(legal): add LOPDP privacy policy and terms of service
Base obligatoria: develop  (nunca main). Máximo recomendado: 400 líneas por PR.
-->

## Descripción del cambio

<!-- ¿Qué cambia y por qué? Entre 2 y 5 líneas, en lenguaje claro. -->

## Issue / tarjeta vinculada

<!-- Obligatorio. Ejemplo: Closes #12 -->
Closes #

## Tipo de PR (marca solo uno)

- [ ] **Backend** (`feature/<modulo>-be`)
- [ ] **Frontend** (`feature/<modulo>-fe`)
- [ ] **Docs / Ops** (`docs/*`, `chore/*`, `ci/*`)

**Autor (responsable de la rama):** @

**Revisor asignado:** @  <!-- B revisa a D · A revisa a B y C · C valida interfaces de A -->

## Pasos para probar

<!-- Pasos numerados que el revisor pueda repetir. Incluye comandos, endpoints o pantallas. -->

1.
2.
3.

**Resultado esperado:**

## Evidencias

<!--
- Backend: pega la salida de ruff check, ruff format --check y pytest (resumen).
- Frontend: capturas a 375 px de ancho (antes / después) de cada pantalla modificada.
- Docs / Ops: enlace o captura del Markdown renderizado.
-->

---

## Checklist general (todos los PR)

- [ ] El PR apunta a `develop` y la rama nació de un `develop` actualizado.
- [ ] CI en verde (no se hace merge con validaciones fallidas).
- [ ] **Cero secretos**: sin `.env`, claves, tokens, contraseñas ni URLs con credenciales (revisé `git status` y `git diff --stat`).
- [ ] **Sin librerías nuevas** (Python o npm) sin aprobación previa del equipo.
- [ ] **Alcance acotado**: solo toca archivos de mi rama; no modifiqué trabajo de otro integrante.
- [ ] Commits en formato Conventional Commits.
- [ ] Puedo explicar cada línea de este PR en la revisión o en la defensa académica.

## Checklist Backend (reglas de `AGENTS.md`)

- [ ] **1. Capas estrictas:** `views.py`, `serializers.py`, `permissions.py` y `admin.py` no contienen lógica de negocio ni `transaction.atomic()`; toda mutación vive en `services.py`.
- [ ] **2. GET puros:** ningún endpoint GET escribe en base de datos ni envía correos.
- [ ] **3. Efectos externos:** emails y llamadas a servicios externos dentro de una transacción van en `transaction.on_commit()`.
- [ ] **4. Concurrencia:** si aplica, `select_for_update()` con orden ascendente por `id` (SaleItem en reservas; User en penalizaciones/batch).
- [ ] **5. Tiempo derivado:** fechas en UTC, PK UUIDv4 y ninguna fase de venta persistida (se usa `sale_phase(sale, now)`).
- [ ] **6. Migraciones:** no edité migraciones ya integradas en `develop`; los cambios estructurales van en una migración nueva.
- [ ] **7. Pruebas:** toda mutación, permiso o concurrencia tiene tests sobre **PostgreSQL 16 real** (`TransactionTestCase` con hilos cuando aplica).
- [ ] **8. Contrato OpenAPI:** `docs/api/openapi.yaml` actualizado y validado (`python manage.py spectacular --validate --file ../docs/api/openapi.yaml`), y se avisó a Frontend si cambió algún endpoint o esquema.
- [ ] **9. Alcance:** implementa solo el objetivo y criterios de aceptación de la rama en curso.
- [ ] Consultas de lectura con `select_related` / `prefetch_related` (sin N+1).
- [ ] `ruff check .` y `ruff format --check .` sin errores.
- [ ] `pytest` pasa al 100% sobre PostgreSQL 16.

## Checklist Frontend

- [ ] `npm run lint` sin errores.
- [ ] `npm run typecheck` sin errores.
- [ ] `npm run build` exitoso.
- [ ] **Sin `localStorage` / `sessionStorage` para autenticación** (sesión por cookies + `X-CSRFToken`).
- [ ] Los tipos de API provienen de `frontend/src/api/schema.d.ts` (regenerado si el contrato cambió).
- [ ] Revisado a **375 px** (mobile-first) con áreas táctiles ≥ 44 px; capturas adjuntas arriba.
- [ ] El Service Worker no cachea rutas `/api/*`.

## Checklist Docs / Ops

- [ ] Los `.md` se ven bien al renderizar en GitHub.
- [ ] Cifras y reglas coinciden con el Blueprint v1.2 FINAL (30 min cancelación, 30 min liberación, 2 h conciliación, 2 strikes / 30 días → 7 días, 72 h disputa, 30 días cooldown de reseñas, pagos fuera de la app).
- [ ] Solo documenta **nombres** de secretos, nunca sus valores.
- [ ] No se modificó `backend/`, `frontend/`, `AGENTS.md`, `CLAUDE.md`, `.agent/rules/utrade.md`, `docs/api/openapi.yaml` ni `.github/workflows/ci.yml` (salvo que el PR sea de esa área).

## Notas para el revisor

<!-- Riesgos, decisiones de diseño, dudas o partes que quieres que se revisen con más atención. -->