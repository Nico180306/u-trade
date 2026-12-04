import type { components } from '../../api/schema'

export type OpenApiErrorCode = components['schemas']['ErrorCodeEnum']

export type FutureApiErrorCode =
  | 'NETWORK_ERROR'
  | 'PROXY_MISCONFIGURED'

export type ApiErrorCode = OpenApiErrorCode | FutureApiErrorCode

export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  // Core / Seguridad HTTP
  NOT_AUTHENTICATED: 'Inicia sesión para continuar.',
  PERMISSION_DENIED: 'No tienes permiso para realizar esta acción.',
  CSRF_FAILED: 'Tu sesión de seguridad expiró. Recarga la página e inténtalo de nuevo.',
  FORBIDDEN_PROXY: 'No pudimos completar la solicitud. Inténtalo de nuevo.',
  UNAUTHORIZED: 'No autorizado.',
  NOT_FOUND: 'El recurso solicitado no existe.',
  METHOD_NOT_ALLOWED: 'Operación no permitida.',
  NOT_ACCEPTABLE: 'Formato de respuesta no soportado.',
  UNSUPPORTED_MEDIA_TYPE: 'Formato de contenido no soportado.',
  THROTTLED: 'Demasiados intentos en poco tiempo. Espera unos segundos e inténtalo de nuevo.',
  PARSE_ERROR: 'La solicitud enviada no tiene un formato válido.',
  VALIDATION_ERROR: 'Revisa los datos ingresados e inténtalo de nuevo.',
  INTERNAL_ERROR: 'Tuvimos un problema. Inténtalo de nuevo más tarde.',
  NETWORK_ERROR: 'No se pudo conectar con el servidor. Verifica tu conexión a internet.',
  PROXY_MISCONFIGURED: 'El proxy de API no está configurado en este entorno.',

  // Auth Core
  CONSENT_REQUIRED: 'Debes aceptar los Términos de Uso y la Política de Privacidad.',
  DISPOSABLE_EMAIL:
    'No se permiten correos temporales o desechables. Usa un correo personal o institucional.',
  EMAIL_ALREADY_REGISTERED: 'Ya existe una cuenta registrada con este correo.',
  INVALID_CREDENTIALS: 'Correo o contraseña incorrectos.',
  INVALID_PASSWORD: 'La contraseña actual no es correcta.',
  INVALID_RESET_TOKEN:
    'El enlace de restablecimiento no es válido o ya expiró. Solicita uno nuevo.',

  // Verificación OTP y correos
  EMAIL_NOT_VERIFIED:
    'Verifica tu correo electrónico con el código de 6 dígitos para poder reservar.',
  EMAIL_ALREADY_VERIFIED: 'Este correo ya está verificado.',
  UISEK_NOT_VERIFIED: 'Verifica tu correo institucional @uisek.edu.ec para continuar.',
  UISEK_ALREADY_VERIFIED: 'Tu correo UISEK ya está verificado.',
  UISEK_EMAIL_ALREADY_IN_USE: 'Ese correo institucional ya está vinculado a otra cuenta.',
  INVALID_UISEK_EMAIL: 'Ingresa un correo institucional válido terminado en @uisek.edu.ec.',
  OTP_INVALID: 'El código no coincide. Revísalo e inténtalo otra vez.',
  OTP_EXPIRED_OR_INVALID: 'El código venció o no es válido. Solicita uno nuevo.',
  OTP_LOCKED: 'Alcanzaste el límite de intentos. Solicita un nuevo código.',
  OTP_RATE_LIMITED: 'Has solicitado varios códigos. Espera 15 minutos antes de pedir otro.',
  EMAIL_DELIVERY_FAILED:
    'No pudimos enviar el código de verificación en este momento. Inténtalo de nuevo en unos minutos.',

  // Vendedores y solicitudes
  ALREADY_A_SELLER: 'Tu cuenta ya tiene un perfil de vendedor.',
  SELLER_APPLICATION_ALREADY_PENDING: 'Tu solicitud para vender ya está en revisión.',
  SELLER_APPLICATION_NOT_PENDING: 'Esta solicitud ya fue revisada y no se encuentra pendiente.',
  REJECTION_REASON_REQUIRED: 'Debes indicar el motivo de rechazo.',
  NOT_A_SELLER: 'Esta sección es exclusiva para vendedores aprobados en U-Trade.',

  // Ventas y multimedia
  INVALID_MEDIA_ASSET: 'La imagen seleccionada no es válida o no pertenece a U-Trade.',
  MEDIA_NOT_CONFIGURED: 'El servicio de imágenes no está disponible en este momento.',
  SALE_REQUIRES_ITEMS: 'Agrega al menos un producto activo antes de publicar la venta.',
  SALE_INVALID_SCHEDULE:
    'La hora de fin debe ser posterior a la hora de inicio y estar en el futuro para publicar.',
  STOCK_EDIT_REQUIRES_DELTA:
    'En una venta publicada, ajusta el stock usando los botones +1, +5 o −1.',
  ITEM_HAS_RESERVATIONS:
    'Este producto ya tiene reservas y no se puede eliminar ni cambiar su precio.',
  INVALID_STOCK_ADJUSTMENT:
    'El ajuste de stock no es válido o dejaría el stock inicial por debajo de 1.',
  SELLER_HAS_ACTIVE_SALES:
    'No puedes eliminar tu cuenta mientras tengas ventas publicadas activas o próximas.',

  // Reservas y liberación
  USER_SUSPENDED:
    'Tu cuenta está temporalmente suspendida para hacer nuevas reservas. Revisa el detalle de tu suspensión.',
  INSUFFICIENT_STOCK: 'No hay suficientes unidades disponibles. Actualiza la cantidad.',
  TOO_MANY_ACTIVE_RESERVATIONS:
    'Alcanzaste el límite de 5 reservas activas simultáneas. Retira o cancela una antes de reservar otra.',
  CANNOT_RESERVE_OWN_SALE: 'No puedes reservar productos en tu propia venta.',
  MAX_PER_BUYER_EXCEEDED:
    'Superaste el máximo de unidades permitidas por comprador para este producto.',
  IDEMPOTENCY_KEY_REUSED:
    'Detectamos un cambio en tu pedido anterior. Confirma nuevamente para enviar la reserva actualizada.',
  PUBLIC_CODE_GENERATION_FAILED:
    'No pudimos generar tu código de retiro en este momento. Intenta confirmar nuevamente.',
  RESERVATION_NOT_CONFIRMED: 'Esta reserva ya no está activa y no admite esta acción.',
  CANCELLATION_WINDOW_CLOSED:
    'Ya pasó el plazo de cancelación (hasta 30 minutos antes de finalizar la venta).',
  RELEASE_REASON_REQUIRED: 'Debes indicar un motivo para liberar esta reserva.',
  RELEASE_LOCK_ACTIVE:
    'Aún no puedes liberar esta reserva. Deben pasar 30 minutos desde el inicio de la venta o la creación del pedido.',
  DISPUTE_WINDOW_CLOSED:
    'El plazo de 72 horas para disputar este No-Show ya cerró.',
  DISPUTE_ALREADY_EXISTS: 'Ya existe una disputa para esta reserva.',
  STRIKE_VOIDED: 'Este strike fue anulado y no se puede disputar.',
  STRIKE_ALREADY_VOIDED: 'Este strike ya fue anulado.',
  VOID_REASON_REQUIRED: 'Debes indicar el motivo para anular el strike.',
  DISPUTE_NOT_OPEN: 'Esta disputa ya fue resuelta.',
  RESOLUTION_NOTE_REQUIRED: 'Debes indicar una nota para resolver la disputa.',
  SALE_PHASE_INVALID: 'La venta ya no se encuentra en una fase válida para esta acción.',

  // Reseñas y reportes
  RESERVATION_NOT_DELIVERED: 'Solo puedes reseñar una reserva entregada.',
  REVIEW_ALREADY_EXISTS: 'Esta reserva ya tiene una reseña.',
  SELLER_COOLDOWN_30D:
    'Ya calificaste a este emprendimiento en los últimos 30 días.',
  CANNOT_REVIEW_OWN_SALE: 'No puedes reseñar tu propia venta.',
  MODERATION_REASON_REQUIRED: 'Debes indicar un motivo para moderar la reseña.',
  REVIEW_ALREADY_HIDDEN: 'Esta reseña ya está oculta.',
  REVIEW_NOT_HIDDEN: 'Esta reseña no está oculta.',
  REPORT_ALREADY_EXISTS: 'Ya tienes un reporte abierto sobre este contenido.',
  CANNOT_REPORT_OWN_TARGET: 'No puedes reportar tu propio contenido.',
  REPORT_NOT_OPEN: 'Este reporte ya fue revisado y no está abierto.',

  // Validación QR y entrega presencial
  QR_INVALID_FORMAT:
    'El código QR escaneado no pertenece a U-Trade o tiene un formato inválido.',
  QR_INVALID_SIGNATURE:
    'La firma de seguridad del código QR no es válida. Pide al comprador recargar su pedido o usa el código manual.',
  QR_INVALID_OWNER:
    'Este código QR corresponde a una venta de otro vendedor y no puede validarse desde tu cuenta.',
  PICKUP_CODE_NOT_FOUND:
    'No encontramos ninguna reserva en esta venta con ese código. Revísalo e intenta nuevamente.',
  ALREADY_DELIVERED: 'Esta reserva ya fue marcada como entregada anteriormente.',
}

const DEFAULT_ERROR_MESSAGE = 'No pudimos completar la solicitud. Inténtalo de nuevo.'

function isApiErrorCode(code: string): code is ApiErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)
}

export function extractPositiveSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.ceil(value)
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.ceil(parsed)
    }
  }
  return null
}

export function formatWaitDuration(seconds: number): string {
  const safeSeconds = Math.max(1, Math.ceil(seconds))
  if (safeSeconds < 60) {
    return `${safeSeconds} ${safeSeconds === 1 ? 'segundo' : 'segundos'}`
  }

  if (safeSeconds >= 3600) {
    const hours = Math.floor(safeSeconds / 3600)
    const remainingMinutes = Math.floor((safeSeconds % 3600) / 60)
    if (remainingMinutes === 0) {
      return `${hours} ${hours === 1 ? 'hora' : 'horas'}`
    }
    return `${hours} h ${remainingMinutes} min`
  }

  const minutes = Math.floor(safeSeconds / 60)
  const remainder = safeSeconds % 60
  if (remainder === 0) {
    return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
  }
  return `${minutes} min ${remainder} s`
}

export function formatRateLimitMessage(
  code: string,
  details?: Record<string, unknown>,
): string | null {
  if (!details) {
    return null
  }

  if (code === 'OTP_RATE_LIMITED') {
    const retryAfter =
      extractPositiveSeconds(details.retry_after_seconds) ??
      extractPositiveSeconds(details.wait_seconds)
    if (retryAfter !== null) {
      return `Has alcanzado el límite de 3 envíos en 15 minutos. Intenta de nuevo en ${formatWaitDuration(retryAfter)}.`
    }
  }

  if (code === 'THROTTLED') {
    const waitSeconds =
      extractPositiveSeconds(details.wait_seconds) ??
      extractPositiveSeconds(details.retry_after_seconds)
    if (waitSeconds !== null) {
      return `Demasiados intentos en poco tiempo. Intenta nuevamente en ${formatWaitDuration(waitSeconds)}.`
    }
  }

  return null
}

/** Devuelve el mensaje en español para un código de API (con soporte para tiempos de espera 429). */
export function getErrorMessage(
  code?: string | null,
  fallbackMessage?: string,
  details?: Record<string, unknown>,
): string {
  if (code) {
    const rateLimitMessage = formatRateLimitMessage(code, details)
    if (rateLimitMessage) {
      return rateLimitMessage
    }
    if (isApiErrorCode(code)) {
      return ERROR_MESSAGES[code]
    }
  }

  return fallbackMessage?.trim() || DEFAULT_ERROR_MESSAGE
}
