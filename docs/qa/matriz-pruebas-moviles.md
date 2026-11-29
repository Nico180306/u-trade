# Matriz de Pruebas Físicas en Dispositivos Reales — U-Trade

**Versión:** 1.0 (alineada a U-Trade v1.2 FINAL)

**Responsable:** Integrante D (QA & Ops Lead)

**Alcance:** Fase 0 (spikes) y Fase 10 (PWA polish)

**Navegadores objetivo:** Safari móvil sobre iOS y Chrome móvil sobre Android

> Estas pruebas se ejecutan en **celulares reales**, no en emuladores, porque los riesgos que cubren (cookies, cámara, modo avión) se comportan distinto en un dispositivo físico.

**Estados posibles:** `PENDIENTE` (por defecto), `PASS` o `FAIL`. Se cambia a mano al ejecutar cada prueba.

---

## 1. Dispositivos usados

Completar antes de ejecutar las pruebas.

| Dispositivo | Modelo | Versión de SO | Navegador y versión | Tipo de red |
|---|---|---|---|---|
| iOS | | | Safari | Wi-Fi / 4G |
| Android | | | Chrome | Wi-Fi / 4G |

## 2. Requisitos generales

- [ ] URL de **Preview** del frontend (Cloudflare Pages), proporcionada por el equipo de frontend.
- [ ] Backend de pruebas accesible desde esa URL.
- [ ] **Cuenta compradora** con correo verificado.
- [ ] **Cuenta vendedora** aprobada, con una venta en fase ACTIVA y stock disponible.
- [ ] **Cuenta compradora con 2 strikes vigentes en los últimos 30 días** (para QA-07; coordinar con Backend la preparación de estos datos).
- [ ] Dos celulares disponibles para QA-03 (uno muestra el QR y el otro lo escanea).
- [ ] Datos móviles 4G activos para QA-02.

## 3. Resumen de casos

| ID | Categoría | Navegador / SO | Escenario | Estado |
|---|---|---|---|---|
| QA-01 | Cookies / Auth | Safari / iOS | Cierre y reapertura del navegador tras iniciar sesión | PENDIENTE |
| QA-02 | Cookies / Auth | Chrome / Android | Peticiones `POST`/`PATCH` en red móvil 4G | PENDIENTE |
| QA-03 | QR / Cámara | Safari / iOS | Escaneo del QR del comprador desde la pantalla del vendedor | PENDIENTE |
| QA-04 | QR / Contingencia | Chrome / Android | Ingreso por código manual `UT-XXXXXX` | PENDIENTE |
| QA-05 | Rendimiento | iOS y Android | Reserva completa en menos de 60 s | PENDIENTE |
| QA-06 | PWA / Offline | Safari / iOS | Ticket QR en modo avión | PENDIENTE |
| QA-07 | Penalización | Chrome / Android | Bloqueo con 2 strikes vigentes (403 `USER_SUSPENDED`) | PENDIENTE |

## 4. Ejecución por caso

### QA-01 — Cookies / Auth (Safari / iOS)

| Campo | Detalle |
|---|---|
| **Precondiciones** | Cuenta compradora con correo verificado. URL de Preview abierta en Safari |
| **Resultado esperado** | La sesión permanece activa; las cookies `SameSite=Lax` y `Secure` persisten sin desautenticar |
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | |
| **Evidencia** | |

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
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | |
| **Evidencia** | |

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
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | |
| **Tiempo medido** | ___ s |
| **Evidencia** | |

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
| **Estado** | PENDIENTE |
| **Dispositivo / versión** | |
| **Evidencia** | |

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

- Casos PASS: ___ / 7
- Casos FAIL: ___ / 7
- Casos PENDIENTE: ___ / 7
- Riesgos abiertos:
- Fecha de cierre:
- Responsable: Integrante D