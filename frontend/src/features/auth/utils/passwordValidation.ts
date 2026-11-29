export type PasswordRuleId =
  | 'minLength'
  | 'notNumeric'
  | 'notEmailOrLocalPart'
  | 'matchesConfirm'

export interface PasswordRuleCheck {
  id: PasswordRuleId
  label: string
  satisfied: boolean
  errorMessage: string
}

export interface PasswordValidationOptions {
  email?: string
  confirmPassword?: string
}

export interface PasswordValidationResult {
  isValid: boolean
  rules: PasswordRuleCheck[]
  passwordError: string | null
  confirmError: string | null
}

const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SIMILARITY_THRESHOLD = 0.7

export function isValidEmailFormat(email: string): boolean {
  return BASIC_EMAIL_PATTERN.test(email.trim())
}

function normalizeAlphanumeric(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

/**
 * Equivalente a `difflib.SequenceMatcher(a, b).quick_ratio()` usado por
 * `UserAttributeSimilarityValidator` de Django (`2 * multisetIntersection / (len(a) + len(b))`).
 */
function sequenceMatcherQuickRatio(a: string, b: string): number {
  if (!a || !b) {
    return 0
  }

  const counts = new Map<string, number>()
  for (const char of b) {
    counts.set(char, (counts.get(char) ?? 0) + 1)
  }

  let matches = 0
  for (const char of a) {
    const remaining = counts.get(char) ?? 0
    if (remaining > 0) {
      matches += 1
      counts.set(char, remaining - 1)
    }
  }

  return (2 * matches) / (a.length + b.length)
}

function isPasswordSimilarToEmail(password: string, email: string): boolean {
  const trimmedEmail = email.trim().toLowerCase()
  if (!password || !trimmedEmail) {
    return false
  }

  const lowerPassword = password.toLowerCase()
  const alnumPassword = normalizeAlphanumeric(password)
  const localPart = trimmedEmail.includes('@') ? trimmedEmail.split('@')[0] : trimmedEmail
  const alnumLocalPart = normalizeAlphanumeric(localPart)

  if (alnumLocalPart.length >= 4 && alnumPassword.includes(alnumLocalPart)) {
    return true
  }

  const candidates = new Set<string>([trimmedEmail, localPart])
  for (const part of trimmedEmail.split(/\W+/)) {
    if (part) {
      candidates.add(part)
    }
  }

  for (const candidate of candidates) {
    if (sequenceMatcherQuickRatio(lowerPassword, candidate) >= SIMILARITY_THRESHOLD) {
      return true
    }
  }

  return false
}

/**
 * Validación cliente alineada a `AUTH_PASSWORD_VALIDATORS` de Django
 * para impedir que errores tipográficos consuman cuota HTTP (5/hour en registro).
 */
export function validatePasswordClient(
  password: string,
  options: PasswordValidationOptions = {},
): PasswordValidationResult {
  const hasPassword = password.length > 0
  const email = options.email ?? ''

  const minLengthOk = password.length >= 8
  const notNumericOk = hasPassword && !/^\d+$/.test(password)
  const matchesEmailSimilarity = hasPassword && isPasswordSimilarToEmail(password, email)
  const notEmailOrLocalPartOk = hasPassword && !matchesEmailSimilarity

  const rules: PasswordRuleCheck[] = [
    {
      id: 'minLength',
      label: 'Mínimo 8 caracteres',
      satisfied: minLengthOk,
      errorMessage: 'La contraseña debe tener al menos 8 caracteres.',
    },
    {
      id: 'notNumeric',
      label: 'No puede ser solo números',
      satisfied: notNumericOk,
      errorMessage: 'La contraseña no puede ser completamente numérica.',
    },
    {
      id: 'notEmailOrLocalPart',
      label: 'No debe ser similar a tu correo',
      satisfied: notEmailOrLocalPartOk,
      errorMessage: 'La contraseña es demasiado similar a tu correo electrónico.',
    },
  ]

  let confirmError: string | null = null
  if (options.confirmPassword !== undefined) {
    const matchesConfirmOk = hasPassword && password === options.confirmPassword
    rules.push({
      id: 'matchesConfirm',
      label: 'Coincide con la confirmación de contraseña',
      satisfied: matchesConfirmOk,
      errorMessage: 'Las contraseñas no coinciden.',
    })
    if (!matchesConfirmOk) {
      confirmError = 'Las contraseñas no coinciden.'
    }
  }

  const firstPasswordRuleFailure = rules.find(
    (rule) => rule.id !== 'matchesConfirm' && !rule.satisfied,
  )
  const passwordError = firstPasswordRuleFailure?.errorMessage ?? null

  return {
    isValid: passwordError === null && confirmError === null,
    rules,
    passwordError,
    confirmError,
  }
}
