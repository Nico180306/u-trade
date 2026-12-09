import { isValidEmailFormat } from './passwordValidation'

export function validateFullName(value: string): string | undefined {
  return value.trim() ? undefined : 'Ingresa tu nombre completo.'
}

export function validateEmail(value: string): string | undefined {
  const trimmed = value.trim()
  if (!trimmed) return 'Ingresa tu correo electrónico.'
  if (!isValidEmailFormat(trimmed)) return 'Ingresa un correo electrónico con formato válido.'
  return undefined
}

export function validateRequiredPassword(value: string): string | undefined {
  return value ? undefined : 'Ingresa tu contraseña.'
}
