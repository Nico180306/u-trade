# Política de Privacidad de U-Trade

**Versión:** 1.0 (alineada a la arquitectura U-Trade v1.2 FINAL)

**Última actualización:** 28 de noviembre de 2026

**Marco normativo:** Ley Orgánica de Protección de Datos Personales (LOPDP) de Ecuador

> U-Trade es un **proyecto académico estudiantil** de la comunidad de la Universidad Internacional SEK (UISEK), Quito, Ecuador. Esta política explica, en lenguaje claro, qué datos recolectamos, para qué los usamos, con quién se comparten y cómo puedes ejercer tus derechos.

---

## 1. Responsable del tratamiento

| Campo | Detalle |
|---|---|
| Responsable | Equipo del proyecto académico **U-Trade** (estudiantes UISEK) |
| Naturaleza | Proyecto universitario sin fines comerciales |
| Contacto para temas de privacidad | `contacto@utrade.example` *(correo provisional; se actualizará al registrar el dominio del proyecto)* |
| Ubicación | Quito, Pichincha, Ecuador |

## 2. Qué es U-Trade (y qué no es)

U-Trade es una aplicación web móvil (PWA) para descubrir emprendimientos estudiantiles, reservar productos en ventas programadas y validar la entrega presencial con un código QR.

**U-Trade no cobra, procesa ni intermedia dinero.** Los pagos (efectivo, transferencia, DeUna o Peigo) se hacen siempre **fuera de la aplicación**, directamente entre comprador y vendedor. Por eso **no recolectamos datos bancarios ni de tarjetas**.

## 3. Datos personales que recolectamos

| Categoría | Datos | Quién los entrega |
|---|---|---|
| Identificación y contacto | Nombre completo, correo electrónico personal o institucional, número de teléfono | Todos los usuarios al registrarse |
| Verificación | Correo institucional `@uisek.edu.ec` (solo vendedores), fecha de verificación del correo, códigos OTP de 6 dígitos (guardados únicamente como huella criptográfica, nunca en texto) | Compradores y vendedores |
| Solicitud de vendedor | Nombre del emprendimiento, descripción, teléfono de contacto, usuario de Instagram (opcional), logo e imágenes de productos | Vendedores UISEK |
| Actividad en la plataforma | Historial de reservas (venta, productos, cantidades, estado, fechas), entregas confirmadas, cancelaciones | Generado al usar la app |
| Penalizaciones | Registro de ausencias (strikes), disputas, suspensiones y su resolución | Generado por el sistema |
| Reseñas y reportes | Calificación (1 a 5), comentario (hasta 500 caracteres) y reportes que presentes | Compradores / usuarios |
| Datos técnicos mínimos | Dirección IP (para limitar abusos y proteger el servicio), cookies de sesión y de seguridad (CSRF), registros de errores técnicos | Generado automáticamente |
| Auditoría | Registro inmutable de acciones sensibles (por ejemplo: entrega confirmada, reserva liberada, strike anulado) | Generado por el sistema |

**No recolectamos** datos sensibles (salud, origen étnico, creencias, biometría, etc.). La cámara del celular del vendedor se usa únicamente, en tiempo real y en el propio dispositivo, para leer el texto del código QR. U-Trade no toma fotografías, no graba video ni guarda o sube archivos de la cámara; al servidor solo se envía el texto decodificado del código.

## 4. Para qué usamos tus datos (finalidades)

1. **Crear y administrar tu cuenta** y mantener tu sesión iniciada de forma segura.
2. **Verificar tu correo** mediante un código OTP y evitar cuentas falsas o desechables.
3. **Evaluar y aprobar solicitudes de vendedor** (solo estudiantes UISEK, con aprobación de un administrador).
4. **Gestionar reservas**: apartar stock, generar tu código QR y código manual de respaldo (formato `UT-XXXXXX`) y validar la entrega presencial.
5. **Aplicar las reglas de ausencias**: registrar strikes y suspensiones conforme a los Términos y Condiciones, y atender disputas.
6. **Publicar reseñas verificadas** y recalcular la calificación de los emprendimientos.
7. **Enviar correos transaccionales**: códigos OTP, confirmaciones, liberación o cancelación de reservas, strikes y suspensiones.
8. **Seguridad y calidad del servicio**: prevenir abusos, detectar errores y proteger la plataforma.
9. **Cumplir obligaciones legales** y atender solicitudes de las autoridades competentes cuando corresponda.

No usamos tus datos para publicidad, no los vendemos y no elaboramos perfiles comerciales.

## 5. Base legal

- **Consentimiento explícito:** al registrarte, debes aceptar de forma expresa y separada los **Términos y Condiciones** y esta **Política de Privacidad** (casillas de verificación no premarcadas). Sin esa aceptación no se crea la cuenta, y el sistema registra en su bitácora de auditoría que la otorgaste.
- **Ejecución del servicio:** el tratamiento necesario para gestionar tus reservas y entregas que solicitas dentro de la plataforma.
- **Interés legítimo de seguridad:** protección contra fraude y abuso (por ejemplo, limitación de intentos por IP).

Puedes **retirar tu consentimiento** en cualquier momento solicitando la eliminación de tu cuenta (sección 9).

## 6. Decisiones automatizadas

La suspensión de reservas por **2 strikes vigentes en 30 días** (duración: **7 días calendario**) se aplica de forma automática. Como garantía para ti:

- Dispones de **72 horas** desde la creación de un strike para **disputarlo**.
- Un **administrador humano** revisa la disputa y puede **anular el strike**; si el strike había provocado una suspensión, esta se levanta.
- Ningún vendedor puede sancionarte por su cuenta.

## 7. Terceros técnicos que procesan datos

Para operar U-Trade usamos proveedores que actúan como **encargados del tratamiento** y reciben solo lo necesario:

| Proveedor | Función | Datos involucrados |
|---|---|---|
| **Neon** (PostgreSQL) | Base de datos principal | Todos los datos de cuenta y actividad |
| **Google Cloud Run** *(o Render como contingencia)* | Alojamiento del servidor (API) | Datos en tránsito durante el procesamiento |
| **Cloudflare** (Pages, DNS, proxy) | Alojamiento de la web, proxy seguro y red | Datos en tránsito, dirección IP |
| **Cloudflare R2** | Copias de seguridad cifradas de la base de datos | Respaldo cifrado (no legible sin la clave) |
| **Cloudinary** | Almacenamiento de imágenes (productos y logos) | Imágenes que suben los vendedores |
| **Resend** | Envío de correos (OTP y notificaciones) | Correo electrónico y contenido del mensaje |
| **Sentry** | Diagnóstico técnico de errores | Solo metadatos técnicos mínimos: traza del error, versión del navegador y sistema operativo, ruta y hora. Sin datos personales ni credenciales |

**Transferencia internacional:** varios de estos proveedores operan servidores fuera de Ecuador (por ejemplo, en Estados Unidos). Al aceptar esta política, entiendes que tus datos pueden tratarse en esas ubicaciones bajo las medidas de seguridad contractuales y técnicas de cada proveedor.

**Datos visibles para otros usuarios:**
- *Vendedores* ven, al validar tu entrega, tu nombre y el detalle de tu pedido.
- *Reseñas* se muestran públicamente con tu calificación y comentario. Si tu correo UISEK está verificado, se muestra la insignia "Comprador UISEK verificado".
- Tu correo y teléfono **no se publican**.

## 8. Conservación, seguridad y copias de seguridad

- **Cuenta activa:** conservamos tus datos mientras tu cuenta exista.
- **Después de eliminar tu cuenta:** tus datos personales se **anonimizan** (sección 9). Solo permanece información histórica **no identificable** necesaria para la integridad del sistema (por ejemplo, que existió una reserva).
- **Copias de seguridad:** se realiza una copia diaria **cifrada** de la base de datos en Cloudflare R2, con **retención de 14 días**. Los respaldos anteriores a ese plazo se eliminan automáticamente. Por esto, tras una solicitud de eliminación, **datos personales previos pueden permanecer en respaldos cifrados hasta 14 días**, sin ser utilizados salvo restauración ante desastre (y, si ocurre, se vuelve a aplicar la anonimización).
- **Seguridad:** conexiones HTTPS, sesiones con cookies `HttpOnly` y `Secure`, protección CSRF, códigos OTP guardados solo como huella (hash), limitación de intentos y registro de auditoría inmutable.
- **Cookies:** usamos únicamente cookies **estrictamente necesarias** (sesión y seguridad CSRF). No usamos cookies de publicidad ni de seguimiento.

## 9. Tus derechos y cómo ejercerlos

Conforme a la LOPDP, puedes ejercer, entre otros, los derechos de **acceso, rectificación y actualización, eliminación, oposición y portabilidad**, así como el derecho a **no ser objeto de decisiones basadas únicamente en tratamiento automatizado** sin posibilidad de revisión.

| Derecho | Cómo ejercerlo |
|---|---|
| **Acceso y rectificación** | Consulta y edita tu nombre y teléfono desde tu perfil (`/api/v1/auth/me/`). Para otros datos, escribe al contacto de la sección 1. |
| **Disputa de un strike** | Dentro de **72 horas** desde que se registró el strike, desde la sección de penalizaciones de la app (`/api/v1/penalties/{id}/dispute/`). Un administrador lo revisa. |
| **Eliminación / anonimización** | Desde tu cuenta, opción "Eliminar mi cuenta" (`POST /api/v1/auth/me/delete/`). |
| **Oposición y otros derechos** | Escribe al contacto de la sección 1 indicando tu solicitud. |

**¿Qué pasa cuando eliminas tu cuenta?**
1. Tu correo se reemplaza por un identificador anónimo (`deleted_<id>@anon.utrade.local`).
2. Tu nombre pasa a "Usuario eliminado" y se borran tu teléfono y correo institucional.
3. Se invalidan tu contraseña y todas tus sesiones, y la cuenta queda desactivada.
4. Tus reservas **confirmadas pendientes se cancelan**.
5. Se conserva únicamente la integridad histórica anónima (reservas, strikes y reseñas sin datos identificables).

**Condición para vendedores:** no es posible eliminar la cuenta si tienes ventas publicadas activas o futuras; primero debes cancelarlas o esperar a que finalicen.

Responderemos tu solicitud en un plazo razonable. Si consideras que tus derechos no fueron atendidos, puedes acudir a la **Superintendencia de Protección de Datos Personales** de Ecuador.

## 10. Menores de edad

U-Trade está pensado para la comunidad universitaria y público general adulto. Si detectamos una cuenta de una persona que no pueda consentir legalmente el tratamiento de sus datos, podremos suspenderla y eliminar su información.

## 11. Cambios a esta política

Si modificamos esta política de forma relevante, publicaremos la nueva versión en `docs/legal/` y en la app, indicando la fecha de actualización. Los cambios importantes se notificarán por correo o dentro de la plataforma.

---

*Documento elaborado como parte del proyecto académico U-Trade. No constituye asesoría legal profesional.*