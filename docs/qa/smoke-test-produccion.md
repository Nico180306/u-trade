# Smoke Test de Producción — Pre-defensa U-Trade

**Responsable:** Integrante D (QA & Ops)
**Duración:** 5 minutos, empezando 15 minutos antes de la presentación.
**Entorno:** https://u-trade.pages.dev (Cloudflare Pages + backend en Render Free + Neon PostgreSQL)

> Objetivo: confirmar en 5 minutos que el flujo completo funciona y tener listo el plan B. Si un paso falla, ir directo a la sección **Contingencias**.

## Antes de empezar

- [ ] Dos celulares cargados: uno con la **cuenta compradora** y otro con la **cuenta vendedora**, ambas con sesión iniciada.
- [ ] La cuenta compradora tiene el **correo verificado** (con Resend en modo prueba no se puede verificar en vivo).
- [ ] La cuenta vendedora tiene una **venta ACTIVA** con stock durante la presentación.
- [ ] Datos móviles activos en ambos celulares, por si falla el Wi-Fi del campus.

## Checklist (5 minutos)

| # | Minuto | Paso | Resultado esperado |
|---|---|---|---|
| 1 | 0:00 | Abrir `https://u-trade.pages.dev/api/v1/health/` en el navegador | `{"status": "ok", "database": "ok"}`. La primera vez puede tardar ~50 s: Render Free está despertando |
| 2 | 1:00 | GitHub → **Actions** → **Scheduled maintenance** → **Run workflow** (rama `develop`) | Termina en verde con `HTTP 200` y `status: ok` (o `partial` con aviso). El secreto aparece como `***` |
| 3 | 2:00 | Sin iniciar sesión, abrir **Ventas de hoy** y entrar al detalle de la venta activa | Se ve la venta con su contador y los productos con stock |
| 4 | 2:30 | Con la cuenta compradora, hacer una **reserva rápida** | Reserva **CONFIRMADA** en menos de 60 s, con QR y código `UT-XXXXXX` en **Mis pedidos** |
| 5 | 3:30 | Con la cuenta vendedora, abrir la venta → **Validar retiro** → escanear el QR del otro celular | La reserva pasa a **Entregada** |
| 6 | 4:30 | Repetir el escaneo del mismo QR | Error **409 ALREADY_DELIVERED** (ya fue entregada) |

## Contingencias

| Problema | Qué hacer |
|---|---|
| `/health/` tarda o da error 502/503 | Esperar 60 s y recargar: Render Free se duerme tras ~15 min sin uso. Por eso se abre 15 min antes |
| `database` distinto de `ok` | Avisar a A: puede ser la conexión con Neon. Usar el plan B (capturas o video) |
| El workflow del cron falla | Revisar en el log si fue HTTP 403 (secreto) o un timeout (Render dormido). No bloquea la demo: las penalizaciones también se calculan al reservar |
| Falla el Wi-Fi del campus | Cambiar a datos móviles o compartir internet desde un celular |
| Muchos `429` (demasiadas peticiones) | Todos en el campus comparten IP (NAT). Usar datos móviles para la demo |
| La cámara no abre o no lee el QR | Pestaña **Código manual**: escribir el `UT-XXXXXX` y elegir la venta |
| Nada funciona | Plan B: mostrar el video o las capturas grabadas del flujo completo |

## Después de la defensa

- [ ] Anotar cualquier falla en un Issue de GitHub, siguiendo la sección 5 de `matriz-pruebas-moviles.md`.