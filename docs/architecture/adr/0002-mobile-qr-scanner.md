# ADR 0002: Estrategia de Escáner QR Móvil en U-Trade

- **Estado:** Propuesto (pendiente de cierre tras pruebas físicas en Preview URL HTTPS)
- **Fecha:** 2026-11-28
- **Rama:** `feature/orden4-fe-core-and-qr-spike`
- **Referencia arquitectónica:** `docs/architecture/blueprint-v1.2-final.md` (§7 Arquitectura QR y §12 Spike 1b)
- **Vista de diagnóstico:** `/spike-qr` (enlazada desde `/bootstrap-check`)

---

## 1. Contexto y Requisitos

En U-Trade, los estudiantes vendedores validan entregas presenciales en el campus escaneando el código QR del comprador (`UTRADE:v1:<reservation_uuid>:<qr_nonce>:<hmac_sha256_b64url>`) desde la PWA en su propio teléfono móvil, con respaldo manual mediante `public_code` (`UT-XXXXXX` + `sale_id`).

Restricciones técnicas y de producto:
1. Debe funcionar sobre **HTTPS** en **Safari iOS** y **Chrome Android** físicos (Cloudflare Pages Preview URL y producción).
2. Debe abrir la cámara trasera (`facingMode: "environment"`), incluir `<video playsInline muted autoPlay>` (requisito obligatorio de Safari iOS) y liberar todos los tracks de `MediaStream` al detener o desmontar.
3. No debe existir nunca más de un `MediaStream` activo de forma simultánea.
4. La biblioteca `html5-qrcode` está **descartada** en U-Trade v1.2 por peso, mantenimiento estancado y problemas recurrentes de gestión de cámara en Safari iOS.
5. Debe ser compatible con **Vite 8.4 + TypeScript 6.0 + React 19.3 + Node 24** y empaquetar correctamente su Web Worker en `dist/` para Cloudflare Pages.

---

## 2. Opciones Evaluadas

| Opción | Ventajas | Desventajas | Decisión |
| :--- | :--- | :--- | :--- |
| **A. Solo `BarcodeDetector` nativo** | Cero dependencias externas, aceleración nativa en Chrome Android. | **No soportado en Safari iOS** (WebKit), bloquea a vendedores con iPhone. | Descartada como solución única |
| **B. `html5-qrcode`** | API conocida. | **Descartada por arquitectura v1.2** (bundle pesado, bugs en iOS Safari, mantenimiento inactivo). | Descartada |
| **C. Híbrido: `BarcodeDetector` nativo + fallback `qr-scanner` (Nimiq)** | Máximo rendimiento en Android Chrome (nativo) + cobertura completa en Safari iOS/Firefox vía Web Worker de `qr-scanner`; un único `MediaStream` controlado por React; tipos TS nativos y worker empaquetado en `dist/`. | Añade `qr-scanner` (~15 KB gzip + worker embebido/chunk en `dist/`). | **Seleccionada para Spike físico** |

---

## 3. Diseño Técnico Validado en el Spike (`/spike-qr`)

1. **Propiedad única de la cámara (`MediaStream`):**
   - `QrSpikePage` solicita un único `MediaStream` mediante `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })` y lo conecta a un `<video playsInline muted autoPlay>`.
   - Al cambiar de motor (`BarcodeDetector` ↔ `qr-scanner`), detener el escáner o desmontar el componente, se cancela el bucle de escaneo y se liberan todos los tracks (`stream.getTracks().forEach((t) => t.stop())`) o se reutiliza el mismo `<video>` con `QrScanner.scanImage(video, { qrEngine })`, garantizando que nunca haya dos streams simultáneos.
2. **Selección automática de motor:**
   - Si `window.BarcodeDetector` existe y `BarcodeDetector.getSupportedFormats()` incluye `'qr_code'`, se selecciona `BarcodeDetector` nativo por defecto.
   - En navegadores sin soporte (Safari iOS, Firefox), cae automáticamente a `qr-scanner` (Web Worker ZXing/WASM-JS).
   - Se ofrece un selector manual en `/spike-qr` para comparar ambos motores en dispositivos compatibles sin abrir un segundo stream.
3. **Respaldo manual y errores de permiso:**
   - Mensajes claros en español para permiso denegado (`NotAllowedError`), cámara no disponible (`NotFoundError`), cámara ocupada (`NotReadableError`) y contexto no seguro (HTTP).
   - Formulario manual de respaldo para ingresar `UT-XXXXXX` o el payload QR completo.

---

## 4. Matriz de Pruebas Físicas (Completar en Preview URL HTTPS)

> **Instrucciones:** Despliega la rama en Cloudflare Pages (URL HTTPS), abre `/spike-qr` en dispositivos físicos reales y registra la evidencia en esta tabla antes de aprobar el ADR.

### 4.1 Dispositivos y entorno

- **Preview URL HTTPS probada:** `https://<preview>.pages.dev/spike-qr` *(completar)*
- **Payload QR de prueba usado:** `UTRADE:v1:00000000-0000-4000-8000-000000000001:test-nonce:demo-sig` *(o equivalente)*

| Dispositivo / OS | Navegador + Versión | Permiso cámara | Cámara trasera (`environment`) | Video inline (`playsInline`) | Motor usado | Tiempo 1.ª detección (ms) | Latencia frame (ms) | Liberación cámara al salir | Fallback manual | Resultado |
| :--- | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| iPhone *(modelo / iOS X.Y)* | Safari iOS *(versión)* | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | `qr-scanner` | `___ ms` | `___ ms` | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | ☐ Pasa / ☐ Bloqueado |
| Android *(modelo / Android X)* | Chrome Android *(versión)* | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | `BarcodeDetector` | `___ ms` | `___ ms` | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | ☐ Pasa / ☐ Bloqueado |
| Android *(mismo dispositivo, modo fallback)* | Chrome Android *(versión)* | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | `qr-scanner` | `___ ms` | `___ ms` | ☐ OK / ☐ Fallo | ☐ OK / ☐ Fallo | ☐ Pasa / ☐ Bloqueado |

### 4.2 Casos de borde físicos

- [ ] **Luz exterior / pantalla con brillo alto (QR en pantalla de otro teléfono):** *(anotar observaciones)*
- [ ] **Permiso denegado inicialmente y re-habilitado:** mensaje claro + acceso inmediato a código manual `UT-XXXXXX`.
- [ ] **Cambio de pestaña / bloqueo de pantalla / navegación hacia atrás (`/bootstrap-check`):** el indicador de cámara del sistema operativo (punto verde/naranja) se apaga inmediatamente al desmontar `/spike-qr`.
- [ ] **Cambio entre motor nativo y `qr-scanner` (en Android):** sin congelamiento ni error `NotReadableError` (sin doble `MediaStream`).

---

## 5. Consecuencias y Siguientes Pasos (Orden 7: `feature/qr-validation-fe`)

- **Si la matriz pasa al 100%:** congelar esta arquitectura como ADR **Aceptado** y extraer el núcleo de escaneo (`useQrScanner` / `QrScannerView`) para `POST /api/v1/qr/preview/` y `POST /api/v1/qr/confirm/` en Orden 7.
- **Si Safari iOS presenta degradación o error de Worker:** documentar el síntoma exacto en la sección 4.2 y ajustar `maxScansPerSecond` / resolución de `getUserMedia` (ej. `width: { ideal: 1280 }`) antes de Orden 7.
- **Evidencia de build (`dist/`):** confirmar que el worker de `qr-scanner` queda empaquetado correctamente en `frontend/dist/` sin 404 ni errores de MIME en Cloudflare Pages.
