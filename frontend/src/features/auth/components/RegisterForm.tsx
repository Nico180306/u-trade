import { useId, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Input } from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { useRegister } from '../hooks'
import { isValidEmailFormat, validatePasswordClient } from '../utils/passwordValidation'
import { PasswordRequirements } from './PasswordRequirements'

export interface RegisterFormProps {
  onSuccess?: () => void
  submitLabel?: string
}

interface RegisterFieldErrors {
  full_name?: string
  email?: string
  password?: string
  accept_terms?: string
  accept_privacy?: string
}

export function RegisterForm({
  onSuccess,
  submitLabel = 'Crear cuenta',
}: RegisterFormProps) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [password, setPassword] = useState('')
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [acceptPrivacy, setAcceptPrivacy] = useState(false)
  const [submittedAttempt, setSubmittedAttempt] = useState(false)
  const [clientError, setClientError] = useState<string | null>(null)
  const [clientFieldErrors, setClientFieldErrors] = useState<RegisterFieldErrors>({})

  const termsId = useId()
  const termsErrorId = `${termsId}-error`
  const privacyId = useId()
  const privacyErrorId = `${privacyId}-error`
  const fullNameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const acceptTermsRef = useRef<HTMLInputElement>(null)
  const acceptPrivacyRef = useRef<HTMLInputElement>(null)

  const registerMutation = useRegister()
  const serverFieldErrors = getFieldErrors(registerMutation.error)
  const passwordValidation = validatePasswordClient(password, { email })

  const termsError = clientFieldErrors.accept_terms ?? serverFieldErrors.accept_terms
  const privacyError = clientFieldErrors.accept_privacy ?? serverFieldErrors.accept_privacy
  const hasConsentError = Boolean(termsError || privacyError)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmittedAttempt(true)
    setClientError(null)

    const trimmedFullName = fullName.trim()
    const trimmedEmail = email.trim()
    const nextFieldErrors: RegisterFieldErrors = {}

    if (!trimmedFullName) {
      nextFieldErrors.full_name = 'Ingresa tu nombre completo.'
    }

    if (!trimmedEmail) {
      nextFieldErrors.email = 'Ingresa tu correo electrónico.'
    } else if (!isValidEmailFormat(trimmedEmail)) {
      nextFieldErrors.email = 'Ingresa un correo electrónico con formato válido.'
    }

    if (!passwordValidation.isValid && passwordValidation.passwordError) {
      nextFieldErrors.password = passwordValidation.passwordError
    }

    if (!acceptTerms) {
      nextFieldErrors.accept_terms =
        'Debes aceptar los Términos de Uso para crear tu cuenta.'
    }

    if (!acceptPrivacy) {
      nextFieldErrors.accept_privacy =
        'Debes aceptar la Política de Privacidad (LOPDP) para crear tu cuenta.'
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setClientFieldErrors(nextFieldErrors)
      if (nextFieldErrors.full_name || nextFieldErrors.email || nextFieldErrors.password) {
        setClientError(
          nextFieldErrors.full_name ??
            nextFieldErrors.email ??
            nextFieldErrors.password ??
            'Revisa los requisitos del formulario antes de continuar.',
        )
      } else {
        setClientError(
          'Debes aceptar los Términos de Uso y la Política de Privacidad (LOPDP) para crear tu cuenta.',
        )
      }

      const firstInvalidField = nextFieldErrors.full_name
        ? fullNameRef.current
        : nextFieldErrors.email
          ? emailRef.current
          : nextFieldErrors.password
            ? passwordRef.current
            : nextFieldErrors.accept_terms
              ? acceptTermsRef.current
              : acceptPrivacyRef.current

      if (firstInvalidField) {
        firstInvalidField.scrollIntoView({ behavior: 'smooth', block: 'center' })
        firstInvalidField.focus({ preventScroll: true })
      }
      return
    }

    setClientFieldErrors({})

    registerMutation.mutate(
      {
        email: trimmedEmail,
        password,
        full_name: trimmedFullName,
        phone_number: phoneNumber.trim(),
        accept_terms: acceptTerms,
        accept_privacy: acceptPrivacy,
      },
      {
        onSuccess: () => {
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {(clientError || registerMutation.isError) && (
        <Alert variant="error">
          {clientError ?? getErrorMessage(registerMutation.error)}
        </Alert>
      )}

      <Input
        ref={fullNameRef}
        label="Nombre completo"
        type="text"
        name="full_name"
        autoComplete="name"
        placeholder="Ej. María Pérez"
        maxLength={150}
        value={fullName}
        onChange={(event) => {
          setFullName(event.target.value)
          if (clientFieldErrors.full_name) {
            setClientFieldErrors((prev) => ({ ...prev, full_name: undefined }))
          }
          if (clientError) setClientError(null)
        }}
        error={clientFieldErrors.full_name ?? serverFieldErrors.full_name}
        required
      />

      <Input
        ref={emailRef}
        label="Correo electrónico"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        placeholder="tu.correo@ejemplo.com"
        hint="Aceptamos correos personales o @uisek.edu.ec (no correos desechables)."
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
          if (clientFieldErrors.email) {
            setClientFieldErrors((prev) => ({ ...prev, email: undefined }))
          }
          if (clientError) setClientError(null)
        }}
        error={clientFieldErrors.email ?? serverFieldErrors.email}
        required
      />

      <Input
        label="Teléfono (opcional)"
        type="tel"
        name="phone_number"
        autoComplete="tel"
        inputMode="tel"
        placeholder="0991234567"
        maxLength={20}
        value={phoneNumber}
        onChange={(event) => setPhoneNumber(event.target.value)}
        error={serverFieldErrors.phone_number}
      />

      <div className="space-y-2">
        <Input
          ref={passwordRef}
          label="Contraseña"
          type="password"
          name="password"
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
            if (clientFieldErrors.password) {
              setClientFieldErrors((prev) => ({ ...prev, password: undefined }))
            }
            if (clientError) setClientError(null)
          }}
          error={clientFieldErrors.password ?? serverFieldErrors.password}
          required
        />

        <PasswordRequirements
          rules={passwordValidation.rules}
          hasValue={password.length > 0}
          showErrors={submittedAttempt}
        />
      </div>

      <fieldset
        className={[
          'space-y-3 rounded-xl border p-3 transition-colors',
          hasConsentError
            ? 'border-rose-300 bg-rose-50/40'
            : 'border-slate-200 bg-slate-50',
        ].join(' ')}
      >
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
          Consentimiento obligatorio (LOPDP)
        </legend>

        <div className="space-y-1">
          <label
            htmlFor={termsId}
            className={[
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-2.5 py-2 text-sm transition-colors',
              termsError
                ? 'border-rose-500 bg-rose-50 text-slate-900'
                : 'border-transparent text-slate-700',
            ].join(' ')}
          >
            <input
              ref={acceptTermsRef}
              id={termsId}
              name="accept_terms"
              type="checkbox"
              checked={acceptTerms}
              aria-invalid={termsError ? 'true' : undefined}
              aria-describedby={termsError ? termsErrorId : undefined}
              onChange={(event) => {
                const checked = event.target.checked
                setAcceptTerms(checked)
                if (checked && clientFieldErrors.accept_terms) {
                  setClientFieldErrors((prev) => ({ ...prev, accept_terms: undefined }))
                }
                if (clientError) setClientError(null)
              }}
              className={[
                'mt-0.5 h-5 w-5 shrink-0 rounded text-slate-900 accent-slate-900 focus:outline-none focus:ring-2',
                termsError
                  ? 'border-rose-500 ring-2 ring-rose-200 focus:ring-rose-300'
                  : 'border-slate-300 focus:ring-slate-300',
              ].join(' ')}
              required
            />
            <span>
              Acepto los <strong>Términos de Uso</strong> de U-Trade, incluyendo las reglas de
              reservas, ausencias automáticas (strikes) y disputas.
            </span>
          </label>
          {termsError && (
            <p id={termsErrorId} role="alert" className="px-1 text-xs font-medium text-rose-600">
              {termsError}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label
            htmlFor={privacyId}
            className={[
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-2.5 py-2 text-sm transition-colors',
              privacyError
                ? 'border-rose-500 bg-rose-50 text-slate-900'
                : 'border-transparent text-slate-700',
            ].join(' ')}
          >
            <input
              ref={acceptPrivacyRef}
              id={privacyId}
              name="accept_privacy"
              type="checkbox"
              checked={acceptPrivacy}
              aria-invalid={privacyError ? 'true' : undefined}
              aria-describedby={privacyError ? privacyErrorId : undefined}
              onChange={(event) => {
                const checked = event.target.checked
                setAcceptPrivacy(checked)
                if (checked && clientFieldErrors.accept_privacy) {
                  setClientFieldErrors((prev) => ({ ...prev, accept_privacy: undefined }))
                }
                if (clientError) setClientError(null)
              }}
              className={[
                'mt-0.5 h-5 w-5 shrink-0 rounded text-slate-900 accent-slate-900 focus:outline-none focus:ring-2',
                privacyError
                  ? 'border-rose-500 ring-2 ring-rose-200 focus:ring-rose-300'
                  : 'border-slate-300 focus:ring-slate-300',
              ].join(' ')}
              required
            />
            <span>
              Acepto la <strong>Política de Privacidad</strong> y el tratamiento de mis datos
              personales conforme a la LOPDP (Ecuador).
            </span>
          </label>
          {privacyError && (
            <p id={privacyErrorId} role="alert" className="px-1 text-xs font-medium text-rose-600">
              {privacyError}
            </p>
          )}
        </div>
      </fieldset>

      <Button type="submit" fullWidth size="lg" loading={registerMutation.isPending}>
        {submitLabel}
      </Button>
    </form>
  )
}
