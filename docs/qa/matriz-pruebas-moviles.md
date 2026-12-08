# Matriz de Pruebas Físicas en Dispositivos Reales — U-Trade

**Versión:** 1.0 (alineada a U-Trade v1.2 FINAL)

**Responsable:** Integrante D (QA & Ops Lead)

**Alcance:** Fase 0 (spikes) y Fase 10 (PWA polish)

**Navegadores objetivo:** Safari móvil sobre iOS y Chrome móvil sobre Android

> Estas pruebas se ejecutan en **celulares reales**, no en emuladores, porque los riesgos que cubren (cookies, cámara, modo avión) se comportan distinto en un dispositivo físico.

**Estados posibles:** `PENDIENTE` (por defecto), `PASS` o `FAIL`. Se cambia a mano al ejecutar cada prueba.

---

## 1. Dispositivos usados

Entorno probado: `https://u-trade.pages.dev` (Cloudflare Pages + backend en Render Free, `develop` en `534c3c8`).

| Dispositivo | Modelo | Versión de SO | Navegador y versión | Tipo de red |
|---|---|---|---|---|
| iOS | Sin dispositivo disponible | — | Safari | — |
| Android | Samsung Galaxy A55 5G (SM-A556E/DS) | Android 17 | Chrome 158.0.8127.92 | 5G (Wi-Fi apagado) |

> **Nota (01/12/2026):** el equipo no contó con un iPhone. Por indicación de A, QA-01 se ejecutó en Chrome Android. Queda pendiente repetirlo en Safari iOS si se consigue un dispositivo.

> **Actualización 04/12/2026:** en la ronda final (`develop` en `18c344a`) se usó el mismo Galaxy A55, con la PWA instalada como WebAPK, en Wi-Fi y 5G, y un iPhone prestado por una tester externa. El detalle está en la **sección 8**.

## 2. Requisitos generales

- [x] URL de **Preview** del frontend (Cloudflare Pages), proporcionada por el equipo de frontend: `https://u-trade.pages.dev`.
- [x] Backend de pruebas accesible desde esa URL (`GET /api/v1/health/` verificado por A).
- [x] **Cuenta compradora** con correo verificado. *Verificada el 04/12/2026 con OTP real (Resend con dominio propio `utrade-uisek.me`).*
- [x] **Cuenta vendedora** aprobada, con una venta en fase ACTIVA y stock disponible. *Venta de prueba "Ramos" del 04/12/2026.*
- [ ] **Cuenta compradora con 2 strikes vigentes en los últimos 30 días** (para QA-07; coordinar con Backend la preparación de estos datos).
- [x] Dos dispositivos disponibles para QA-03 (uno muestra el QR y el otro lo escanea).
- [x] Datos móviles activos para QA-02 (5G).

## 3. Resumen de casos

| ID | Categoría | Navegador / SO | Escenario | Estado |
|---|---|---|---|---|
| QA-01 | Cookies / Auth | Safari / iOS | Cierre y reapertura del navegador tras iniciar sesión | PASS en Chrome Android · iOS EN CURSO |
| QA-02 | Cookies / Auth | Chrome / Android | Peticiones `POST`/`PATCH` en red móvil 4G | PASS |
| QA-03 | QR / Cámara | Safari / iOS | Escaneo del QR del comprador desde la pantalla del vendedor | PASS en Chrome Android · iOS EN CURSO |
| QA-04 | QR / Contingencia | Chrome / Android | Ingreso por código manual `UT-XXXXXX` | PASS |
| QA-05 | Rendimiento | iOS y Android | Reserva completa en menos de 60 s | PASS en Android (11,5 s) · iOS EN CURSO |
| QA-06 | PWA / Offline | Safari / iOS | Ticket QR en modo avión | FAIL en Android → issue #34 |
| QA-07 | Penalización | Chrome / Android | Bloqueo con 2 strikes vigentes (403 `USER_SUSPENDED`) | PENDIENTE (sin datos de prueba) |

## 4. Ejecución por caso

> **Actualización 04/12/2026:** las fichas de esta sección conservan el estado del corte del 01/12/2026, cuando las pruebas estaban bloqueadas por Resend en modo prueba, la falta de una venta ACTIVA y la falta de iPhone. Esos bloqueos ya se resolvieron (OTP real con `utrade-uisek.me` y venta "Ramos"). El estado vigente de cada caso está en la **sección 3** y el detalle de la ronda final en la **sección 8**.

### QA-01 — Cookies / Auth (Safari / iOS)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta compradora con correo verificado. URL de Preview abierta en Safari |
| **Resultado esperado** | La sesión permanece activa; las cookies `SameSite=Lax` y `Secure` persisten sin desautenticar |
| **Estado** | PASS en Chrome Android · Safari iOS PENDIENTE (sin dispositivo) |
| **Dispositivo / versión** | Samsung Galaxy A55 5G (SM-A556E/DS) · Android 17 · Chrome 158.0.8127.92 · 5G |
| **Fecha** | 01/12/2026, 20:53–20:54 (hora Ecuador) |
| **Evidencia** | Con sesión iniciada en `/profile`, se cerró Chrome por completo desde apps recientes, se esperó 1 minuto y se reabrió. Chrome restauró la pestaña ("Vista en vivo de la página"), así que se recargó la página para forzar una petición nueva al servidor: la sesión siguió activa sin pedir contraseña. Verificado por la tester, sin captura. |

**Pasos:**
1. Abrir la URL de Preview en Safari.
2. Iniciar sesión con la cuenta compradora.
3. Cerrar Safari por completo (deslizar la app hacia arriba en el selector de apps).
4. Esperar 1 minuto y volver a abrir Safari en la misma URL.
5. Verificar que la sesión sigue iniciada y que se ven las reservas sin volver a ingresar la contraseña.

### QA-02 — Cookies / Auth (Chrome / Android)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta compradora con correo verificado. Datos móviles 4G activos (Wi-Fi apagado) |
| **Resultado esperado** | La cabecera `X-CSRFToken` es leída y adjuntada correctamente, sin rechazos 403 |
| **Estado** | PASS |
| **Dispositivo / versión** | Samsung Galaxy A55 5G (SM-A556E/DS) · Android 17 · Chrome 158.0.8127.92 · 5G, Wi-Fi apagado |
| **Fecha** | 01/12/2026, 20:37 (hora Ecuador) |
| **Evidencia** | Registro e inicio de sesión de una cuenta compradora nueva con 5G. En `/profile` → "Datos personales" se editó el teléfono y se pulsó "Guardar cambios" (`PATCH`): la app mostró "Tus datos personales fueron actualizados." sin error 403, y el cambio siguió tras recargar. Captura tomada por la tester (no se sube al repositorio porque muestra un teléfono real, LOPDP). |

**Pasos:**
1. Apagar el Wi-Fi y usar datos móviles 4G.
2. Iniciar sesión en Chrome con la cuenta compradora.
3. Ejecutar una acción que modifique datos (crear una reserva o editar el perfil).
4. Verificar que la acción se completa sin error 403.
5. Opcional: con DevTools remoto, confirmar que la petición lleva la cabecera `X-CSRFToken`.

### QA-03 — QR / Cámara (Safari / iOS)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta vendedora aprobada con una venta ACTIVA. Una reserva CONFIRMADA de un comprador, con su QR visible en un segundo celular. Permiso de cámara disponible |
| **Resultado esperado** | Cámara abierta sin latencia excesiva, enfoque rápido e identificación del payload HMAC en menos de 2 segundos |
| **Estado** | PENDIENTE (bloqueado) |
| **Dispositivo / versión** | — |
| **Tiempo medido** | ___ s |
| **Evidencia** | Bloqueado: (1) la cuenta compradora no tiene el correo verificado (Resend en modo prueba), así que no puede reservar ni mostrar el QR; (2) la cuenta vendedora necesita una venta ACTIVA para que aparezca el botón de validar retiro; (3) no hay iPhone. Si no se consigue iPhone, se ejecutará en Chrome Android con el QR mostrado desde una computadora. |

**Pasos:**
1. En el segundo celular, abrir la reserva del comprador y mostrar el QR.
2. En el iPhone, iniciar sesión como vendedor y abrir el escáner.
3. Permitir el acceso a la cámara cuando Safari lo solicite.
4. Apuntar al QR y cronometrar desde que se abre la cámara hasta que se identifica el código.
5. Verificar que se identifica en menos de 2 segundos y que el vendedor ve el detalle del pedido.

### QA-04 — QR / Contingencia (Chrome / Android)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta vendedora aprobada con una venta ACTIVA. Una reserva CONFIRMADA con su código manual `UT-XXXXXX` anotado |
| **Resultado esperado** | El vendedor ingresa el `public_code` (formato `UT-XXXXXX`) junto con la venta (`sale_id`) y el sistema procesa la validación exitosamente |
| **Estado** | PENDIENTE (bloqueado) |
| **Dispositivo / versión** | — |
| **Evidencia** | Bloqueado por los puntos (1) y (2) de QA-03: sin correo verificado no hay reserva ni código `UT-XXXXXX`, y sin venta ACTIVA no aparece el ingreso manual. |

**Pasos:**
1. Con la cuenta vendedora en Chrome Android, abrir la opción de ingreso manual (sin usar la cámara).
2. Ingresar el código `UT-XXXXXX` de la reserva y elegir la venta correspondiente.
3. Verificar que el sistema valida el código y muestra el pedido para entregar.
4. Prueba adicional: ingresar un código incorrecto y confirmar que muestra un error claro sin romperse.

### QA-05 — Rendimiento (iOS y Android)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta compradora verificada y sin suspensión. Al menos una venta con stock disponible. Cronómetro listo |
| **Resultado esperado** | Flujo completo de reserva, desde abrir el catálogo hasta el ticket confirmado, en menos de 60 segundos |
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | iOS: ___ / Android: ___ |
| **Tiempo medido** | iOS: ___ s / Android: ___ s |
| **Evidencia** | |

**Pasos (repetir en cada celular):**
1. Cerrar la app y poner el cronómetro en cero.
2. Abrir el catálogo de "Ventas de hoy" y empezar a cronometrar.
3. Elegir una venta, agregar un producto y confirmar la reserva.
4. Detener el cronómetro cuando aparezca el ticket con el QR.
5. Verificar que el tiempo total es menor a 60 segundos y anotarlo.

### QA-06 — PWA / Offline (Safari / iOS)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Una reserva CONFIRMADA ya creada. La pantalla del ticket abierta al menos una vez con internet |
| **Resultado esperado** | El Service Worker recupera la pantalla de la reserva y renderiza el QR sin conexión a internet |
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | |
| **Evidencia** | |

**Pasos:**
1. Con la reserva creada, abrir su pantalla de ticket con internet.
2. Activar el modo avión.
3. Cerrar y volver a abrir la app, o recargar la pantalla de la reserva.
4. Verificar que la pantalla carga y que el QR se muestra sin conexión.

### QA-07 — Penalización (Chrome / Android)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta compradora con 2 strikes vigentes en los últimos 30 días (datos de prueba preparados por Backend) |
| **Resultado esperado** | El backend responde 403 Forbidden con el código de error `USER_SUSPENDED` y la interfaz bloquea el botón de reserva |
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | |
| **Evidencia** | |

**Pasos:**
1. Iniciar sesión con la cuenta que tiene 2 strikes vigentes.
2. Intentar crear una reserva.
3. Verificar que el botón de reserva está bloqueado y aparece el aviso de suspensión.
4. Si el envío fuera posible, verificar que la respuesta del servidor es 403 con `USER_SUSPENDED`.

## 5. Cómo reportar una falla

Si un caso falla, crear un Issue en GitHub con:
1. **ID del caso** (por ejemplo, QA-03) y un título corto.
2. **Dispositivo, SO y navegador**, con su versión.
3. **Pasos exactos** para reproducirlo.
4. **Resultado esperado** vs. **resultado obtenido**.
5. **Captura de pantalla o video** de la falla.
6. Etiqueta `bug` y asignarlo al responsable del módulo afectado.

## 6. Resumen final

Corte al 04/12/2026 (detalle en la sección 8).

- Casos PASS: 5 / 7 (QA-02 y QA-04; QA-01, QA-03 y QA-05 en Chrome Android, con Safari iOS en curso)
- Casos FAIL: 1 / 7 (QA-06 → issue #34)
- Casos PENDIENTE: 1 / 7 (QA-07 sin cuenta con 2 strikes)
- Riesgos abiertos:
    - QA-06: sin red, la PWA redirige a "Iniciar sesión" y no muestra el QR guardado (#34). Plan B en la defensa: dictar el código `UT-XXXXXX`.
    - Safari iOS (ITP y motor `qr-scanner`): resultados en curso con un iPhone prestado.
    - QA-07: falta preparar una cuenta con 2 strikes vigentes.
- Fecha de cierre: 04/12/2026 (Android). iOS: en curso.
- Responsable: Integrante D


---

## 7. Ronda Ola 7 — PWA, QR físico y producción (01/12/2026)

Casos según la definición de A para la Ola 7 (rama `ops/qa-mobile-and-cron`). Entorno: `https://u-trade.pages.dev` con `develop` en `534c3c8`. Dispositivo Android: Samsung Galaxy A55 5G (SM-A556E/DS), Android 17, Chrome 158.0.8127.92, 5G. Fotos de incógnito tomadas con un segundo celular (Galaxy A33 5G), porque Chrome bloquea capturas en ese modo.

> **Actualización 04/12/2026:** esta tabla conserva el estado del 01/12/2026. Los resultados finales de estos casos (QA-02 y QA-04 PASS, QA-05 PASS en Android, iOS en curso) están en la **sección 8**.

| ID | Escenario (definición de A) | Estado | Fecha / hora (Ecuador) |
|---|---|---|---|
| QA-01 | Safari iOS: instalación en pantalla de inicio, sesión standalone, navegación sin login y reserva rápida | PENDIENTE (sin iPhone) | — |
| QA-02 | Chrome Android: instalación PWA, navegación sin login, reserva rápida, OTP y panel vendedor | PARCIAL: 3 PASS, 3 PENDIENTE | 01/12/2026, 21:34–21:39 |
| QA-03 | Safari iOS: escaneo QR con `qr-scanner`, cámara se apaga al cerrar, permiso denegado → código manual, doble escaneo → 409 | PENDIENTE (bloqueado) | — |
| QA-04 | Chrome Android: lo mismo con `BarcodeDetector` | PENDIENTE (bloqueado) | — |
| QA-05 | iOS + Android: nuevo logotipo y manifest limpio | PENDIENTE (espera `feat/update-brand-logo`) | — |

### QA-02 — Detalle (Chrome Android)

| Paso | Resultado | Evidencia |
|---|---|---|
| Instalación PWA | PASS | Menú ⋮ → "Instalar y crear acceso directo". Aparece el ícono "U-Trade" en la pantalla de inicio |
| Sesión en modo standalone | PASS | Abierta desde el ícono: sin barra de direcciones de Chrome, sesión activa y "Mis pedidos" accesible (0/5 activas) |
| Navegación sin login | PASS | En incógnito, "Ventas de hoy" carga sin cuenta y muestra "Iniciar sesión". Mensaje mostrado: "No hay ventas activas o próximas para hoy" (no había ventas publicadas) |
| Reserva rápida | PENDIENTE | No hay ventas activas hoy y la cuenta compradora no tiene el correo verificado |
| OTP de correo | PENDIENTE | Resend en modo prueba: el código solo queda en los logs del backend |
| Panel vendedor | PENDIENTE | La cuenta vendedora no tiene una venta ACTIVA |

**Observación para A (QA-05):** el ícono instalado muestra un distintivo de Chrome en la esquina y el menú de Chrome sigue ofreciendo "Instalar y crear acceso directo" después de instalar. En Android eso suele indicar que se creó un acceso directo y no una app instalada completa (WebAPK). Revisar el `manifest` (`display`, íconos 192/512 px y `maskable`) junto con `feat/update-brand-logo`.

### Bloqueos abiertos de esta ronda

1. Verificar la cuenta compradora de prueba desde el admin (Resend en modo prueba).
2. Una venta ACTIVA con stock en la cuenta vendedora.
3. Un iPhone para QA-01 y QA-03.
4. Merge de `feat/update-brand-logo` para QA-05.


---

## 8. Ronda final Ola 9 — Cierre de QA físico (04/12/2026)

Rama `ops/qa-final-closure`. Entorno: `https://u-trade.pages.dev` con `develop` en `18c344a`. Venta de prueba "Ramos" (ACTIVA hasta las 23:59). Android: Samsung Galaxy A55 5G (SM-A556E/DS), Android 17, Chrome 158.0.8127.92, PWA instalada como WebAPK, Wi-Fi y 5G. iOS: iPhone prestado por una tester externa, usando la cuenta compradora de prueba.

> Las capturas no se suben al repositorio porque muestran correos y teléfonos reales (LOPDP). Los códigos `UT-XXXXXX` citados son de reservas de prueba.

### Casos de la Ola 7 (definición de A)

| ID | Estado | Fecha / hora (Ecuador) | Evidencia |
|---|---|---|---|
| QA-01 (Safari iOS) | EN CURSO | — | Tester con iPhone ejecutando la guía de pasos iOS |
| QA-02 (Chrome Android) | PASS | 04/12/2026, 18:32–20:47 | OTP real recibido desde `no-reply@utrade-uisek.me` (18:32) y verificado (18:33). Reserva rápida en 11,5 s (`UT-9BZJ3P`, 20:32). Panel vendedor: validación de retiros por QR y por código manual |
| QA-03 (Safari iOS) | EN CURSO | — | Pendiente de la tester |
| QA-04 (Chrome Android, `BarcodeDetector`) | PASS | 04/12/2026, 20:39–20:52 | Motor confirmado en `/bootstrap-check`: "BarcodeDetector (nativo)". Escaneos `UT-9BZJ3P` (20:39) y `UT-B4DYSG` (20:43). El indicador de cámara se apaga al salir del escáner y al cerrar la app. Doble escaneo → 409 (20:44). Código manual `UT-9USD4G` (20:47). Permiso de cámara denegado → aviso "Cámara no disponible" y cambio automático a código manual (~20:52) |
| QA-05 (logo y manifest) | PASS en Android · iOS EN CURSO | 04/12/2026, 18:41 | La app aparece en el cajón de aplicaciones como WebAPK, sin distintivo de Chrome y con el logo nuevo. Resuelve la observación del 01/12/2026 |

### Casos de la matriz original

| ID | Estado | Evidencia |
|---|---|---|
| QA-03 | PASS en Android · iOS EN CURSO | Equivalente ejecutado en Chrome Android (ver QA-04 de la Ola 7). Tiempo medido: 3,22 s con cronómetro manual, que incluye el tiempo de reacción; la lectura observada fue de ≈2 s. Se recomienda grabar la pantalla para medir con precisión |
| QA-04 | PASS | Código manual `UT-9USD4G` validado (20:47) |
| QA-05 | PASS en Android (11,5 s) · iOS EN CURSO | Desde "Ventas de hoy" hasta el ticket con QR |
| QA-06 | **FAIL** → issue #34 | 20:34. En modo avión, al reabrir la app aparece "Sin conexión a internet…" pero redirige a "Iniciar sesión" y no muestra el QR. Al volver la red, la sesión sigue activa (la cookie no se pierde). Causa probable: `RequireAuth` trata un fallo de red como "no autenticado" |
| QA-07 | PENDIENTE | No hay una cuenta con 2 strikes vigentes |

### Otras verificaciones del día

- **Cron (Scheduled maintenance):** Run #4 manual (`workflow_dispatch`) a las 18:38, commit `67427b9`: HTTP 200, `status: ok`, contadores en 0.
- **Reseñas (Ola 8):** reserva `UT-3AM2SV` entregada y calificada con 5★ (20:57). El perfil del vendedor se actualizó al instante a ★5.0/5 con 1 reseña. La reseña muestra solo el nombre de pila del comprador.
- **Reportes:** el modal de reporte funciona en escritorio (20:58) y como *bottom sheet* en móvil (21:01).
- **Reservas:** llegan los correos de confirmación y el stock se descuenta correctamente (17 → 13 tras 4 reservas).

### Observaciones

1. **Issue #35:** el botón "Reportar" aparece en la reseña y en la venta propias. El backend ya lo rechaza (403 `CANNOT_REPORT_OWN_TARGET`), así que es solo de frontend.
2. **Issue #36:** la tarjeta del vendedor muestra "1 reseñas" en vez de "1 reseña". Es cosmético.
3. **Cron programado:** con `*/15 * * * *`, GitHub solo ejecutó 2 corridas automáticas en el día. GitHub no garantiza la puntualidad de los `schedule`. El barrido sigue disponible con *Run workflow* manual.

### Pendientes de esta ronda

1. Resultados de iOS (QA-01, QA-03 y QA-05) antes del cierre de la venta "Ramos".
2. Ejecutar **Daily backup** (`.github/workflows/daily-backup.yml`, `workflow_dispatch`) cuando B fusione `feature/prod-hardening-be` y A cargue los secretos de R2.
