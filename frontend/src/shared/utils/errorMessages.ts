import { ApiError } from '../../api/client'
import {
  ERROR_MESSAGES,
  extractPositiveSeconds,
  formatRateLimitMessage,
  formatWaitDuration,
  getErrorMessage as getCodeErrorMessage,
} from '../constants/errorMessages'
import { formatEcuadorDateTime } from './format'

export { ERROR_MESSAGES, formatWaitDuration }

export function getRateLimitWaitSeconds(error: unknown): number | null {
  if (!(error instanceof ApiError)) {
    return null
  }
  if (error.code === 'OTP_RATE_LIMITED') {
    return (
      extractPositiveSeconds(error.details.retry_after_seconds) ??
      extractPositiveSeconds(error.details.wait_seconds)
    )
  }
  if (error.code === 'THROTTLED') {
    return (
      extractPositiveSeconds(error.details.wait_seconds) ??
      extractPositiveSeconds(error.details.retry_after_seconds)
    )
  }
  return null
}

function firstDetailMessage(details: Record<string, unknown>): string | null {
  for (const value of Object.values(details)) {
    if (typeof value === 'string' && value.trim()) {
      return value
    }
    if (Array.isArray(value)) {
      const firstText = value.find(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
      if (firstText) {
        return firstText
      }
    }
  }
  return null
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) {
    return {}
  }

  const fieldErrors: Record<string, string> = {}
  for (const [key, value] of Object.entries(error.details)) {
    if (typeof value === 'string' && value.trim()) {
      fieldErrors[key] = value
    } else if (Array.isArray(value)) {
      const texts = value.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
      if (texts.length > 0) {
        fieldErrors[key] = texts.join(' ')
      }
    }
  }
  return fieldErrors
}

export function getErrorMessage(
  error: unknown,
  fallback = 'Ocurrió un error inesperado. Intenta nuevamente.',
): string {
  if (error instanceof ApiError) {
    if (error.code === 'OTP_INVALID' && typeof error.details.attempts_remaining === 'number') {
      const remaining = error.details.attempts_remaining
      return remaining === 1
        ? 'El código no coincide. Te queda 1 intento antes de bloquear este código.'
        : `El código no coincide. Te quedan ${remaining} intentos.`
    }
    if (error.code === 'ALREADY_DELIVERED' && typeof error.details.delivered_at === 'string') {
      const deliveredAt = error.details.delivered_at.trim()
      if (deliveredAt) {
        return `Esta reserva ya fue entregada el ${formatEcuadorDateTime(deliveredAt)} (hora Ecuador).`
      }
    }
    const rateLimitMessage = formatRateLimitMessage(error.code, error.details)
    if (rateLimitMessage) {
      return rateLimitMessage
    }
    if (error.code === 'VALIDATION_ERROR') {
      const detail = firstDetailMessage(error.details)
      if (detail) {
        return detail
      }
    }
    return getCodeErrorMessage(error.code, error.message || fallback, error.details)
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}
