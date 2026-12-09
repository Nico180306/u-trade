const ECUADOR_MOBILE_PATTERN = /^09\d{8}$/
const ECUADOR_MOBILE_LENGTH = 10

export const ECUADOR_MOBILE_HINT = '10 dígitos, empieza con 09.'

// Si alguien pega "+593 99 123 4567" se convierte a "0991234567", que es como se escribe en Ecuador.
export function normalizeEcuadorMobile(value: string): string {
  const digits = value.replace(/\D/g, '')
  const localDigits = digits.startsWith('593') ? `0${digits.slice(3)}` : digits
  return localDigits.slice(0, ECUADOR_MOBILE_LENGTH)
}

export function validateEcuadorMobile(
  value: string,
  { required = false }: { required?: boolean } = {},
): string | undefined {
  if (!value) return required ? 'Ingresa tu número de celular.' : undefined
  if (!ECUADOR_MOBILE_PATTERN.test(value)) return 'Ingresa un celular de 10 dígitos que empiece con 09.'
  return undefined
}
