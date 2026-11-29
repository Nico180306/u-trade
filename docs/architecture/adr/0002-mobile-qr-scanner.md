# ADR 0002: Estrategia de Escáner QR Móvil en U-Trade

- **Estado:** **Aceptado** — Validado en dispositivos físicos iOS y Android sobre HTTPS el 28 de noviembre de 2026.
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
| **C. Híbrido: `BarcodeDetector` nativo + fallback `qr-scanner` (Nimiq)** | Máximo rendimiento en Android Chrome (nativo) + cobertura completa en Safari iOS/Firefox vía Web Worker de `qr-scanner`; un único `MediaStream` controlado por React; tipos TS nativos y worker empaquetado en `dist/`. | Añade `qr-scanner@1.4.2` (~10.37 KB gzip el worker en `dist/`). | **Aceptada (validada en Spike físico)** |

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

## 4. Matriz de Pruebas Físicas (Validada en Preview URL HTTPS)

### 4.1 Dispositivos y entorno

- **Preview URL HTTPS probada:** `https://69c83730.u-trade.pages.dev/spike-qr`
- **Payload QR de prueba usado:** `UTRADE:v1:00000000-0000-4000-8000-000000000001:test-nonce:demo-sig`
- **Respaldo manual probado:** `UT-7K9P2M`

| Dispositivo / OS | Navegador | Permiso cámara | Cámara trasera (`environment`) | Video inline (`playsInline`) | Motor usado | Tiempo 1.ª detección (ms) | Latencia frame (ms) | Liberación cámara al salir | Fallback manual | Resultado |
| :--- | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **iPhone 12** (iOS 26.7.2) | Safari iOS | ☑ OK | ☑ OK | ☑ OK | `qr-scanner` (Web Worker; sin `BarcodeDetector`) | `242 ms` | `61 ms` | ☑ OK (punto verde iOS apagado de inmediato) | ☑ OK (`UT-7K9P2M`) | **Pasa** |
| **Infinix Hot 20** (`Infinix X6826`, Android 12) | Chrome Android | ☑ OK | ☑ OK (`camera 0, facing back`, `720×1280`) | ☑ OK | `BarcodeDetector` (nativo) | `289 ms` | `109 ms` | ☑ OK | ☑ OK | **Pasa** |
| **Infinix Hot 20** (`Infinix X6826`, Android 12, modo fallback) | Chrome Android | ☑ OK | ☑ OK (`camera 0, facing back`, `720×1280`) | ☑ OK | `qr-scanner` (cambio en caliente sobre mismo `<video>`) | `470 ms` | `289 ms` | ☑ OK | ☑ OK | **Pasa** |

### 4.2 Casos de borde físicos

- [x] **Detección desde pantalla externa (QR en pantalla de laptop):** lectura exacta del formato `UTRADE:v1` en ambos dispositivos por debajo de `500 ms` (`242 ms` en iPhone 12 con `qr-scanner`; `289 ms` en Infinix Hot 20 con `BarcodeDetector`).
- [x] **Permiso denegado inicialmente (Android 12 / Chrome):** al denegar el permiso de cámara, la app muestra el aviso correspondiente en español, pero el navegador no vuelve a abrir el diálogo nativo de permiso al reintentar (ni tras cerrar pestaña/navegador ni en modo incógnito cuando el bloqueo persiste en el sitio o en el SO). Esto confirma que el **respaldo manual (`UT-XXXXXX`) es obligatorio** y que en Orden 7 conviene incluir instrucciones breves para reactivar el permiso desde los ajustes del sitio/navegador.
- [x] **Detener cámara y navegación hacia atrás (`/bootstrap-check`):** el indicador verde de cámara en iOS 26.7.2 se apaga de inmediato al detener o desmontar `/spike-qr`.
- [x] **Cambio en caliente entre motor nativo y `qr-scanner` (Android 12):** ejecutado sobre el mismo `<video>` (`720×1280`) sin congelamiento ni error `NotReadableError` (sin doble `MediaStream`).

---

## 5. Consecuencias y Siguientes Pasos (Orden 7: `feature/qr-validation-fe`)

- **Arquitectura congelada como ADR Aceptado:** en Orden 7 se extraerá el núcleo de escaneo (`useQrScanner` / `QrScannerView`) basado en el motor híbrido (`BarcodeDetector` nativo + `qr-scanner@1.4.2` en Web Worker) para integrarlo con `POST /api/v1/qr/preview/` y `POST /api/v1/qr/confirm/`.
- **UX obligatoria para permisos denegados:** la vista de escaneo en Orden 7 mantendrá siempre visible el acceso al respaldo manual por `public_code` (`UT-XXXXXX`) e incluirá una guía corta para reactivar la cámara desde el ícono de ajustes del navegador o ajustes del sistema operativo si el usuario la denegó previamente.
- **Evidencia de build (`dist/`):** verificado el empaquetado del worker `frontend/dist/assets/qr-scanner-worker.min-CJaXo3yu.js` (`43.95 kB` / `10.37 kB` gzip) incluido en el precache de Workbox y ejecutado sin errores 404 ni de MIME en la Preview URL HTTPS de Cloudflare Pages.
