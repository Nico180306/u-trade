import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Input, PasswordInput } from '../../../shared/components'
import { AlertCircleIcon, ChevronDownIcon } from '../../../shared/components/icons'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import {
  ECUADOR_MOBILE_HINT,
  normalizeEcuadorMobile,
  validateEcuadorMobile,
} from '../../../shared/utils/phone'
import { useRegister } from '../hooks'
import { validateEmail, validateFullName } from '../utils/fieldValidation'
import { isValidEmailFormat, validatePasswordClient } from '../utils/passwordValidation'
import { clearRegisterDraft, readRegisterDraft, saveRegisterDraft } from '../utils/registerDraft'
import { PasswordRequirements } from './PasswordRequirements'

export interface RegisterFormProps {
  onSuccess?: () => void
  submitLabel?: string
}

const missingStepsFormatter = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' })

interface RegisterFieldErrors {
  full_name?: string
  email?: string
  phone_number?: string
  password?: string
  accept_terms?: string
  accept_privacy?: string
}

export function RegisterForm({
  onSuccess,
  submitLabel = 'Crear cuenta',
}: RegisterFormProps) {
  const [restoredDraft] = useState(readRegisterDraft)
  const [fullName, setFullName] = useState(restoredDraft.fullName)
  const [email, setEmail] = useState(restoredDraft.email)
  const [phoneNumber, setPhoneNumber] = useState(normalizeEcuadorMobile(restoredDraft.phoneNumber))
  const wasRestored = Boolean(restoredDraft.fullName || restoredDraft.email || restoredDraft.phoneNumber)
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
  const phoneRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const acceptTermsRef = useRef<HTMLInputElement>(null)
  const acceptPrivacyRef = useRef<HTMLInputElement>(null)

  const registerMutation = useRegister()

  useEffect(() => {
    saveRegisterDraft({ fullName, email, phoneNumber })
  }, [fullName, email, phoneNumber])
  const serverFieldErrors = getFieldErrors(registerMutation.error)
  const passwordValidation = validatePasswordClient(password, { email })

  const termsError = clientFieldErrors.accept_terms ?? serverFieldErrors.accept_terms
  const privacyError = clientFieldErrors.accept_privacy ?? serverFieldErrors.accept_privacy
  const hasConsentError = Boolean(termsError || privacyError)

  const missingSteps = [
    !fullName.trim() && 'tu nombre',
    !isValidEmailFormat(email.trim()) && 'un correo válido',
    Boolean(validateEcuadorMobile(phoneNumber)) && 'un celular válido (o dejarlo vacío)',
    !passwordValidation.isValid && 'una contraseña que cumpla los requisitos',
    !acceptTerms && 'aceptar los Términos de Uso',
    !acceptPrivacy && 'aceptar la Política de Privacidad',
  ].filter((step): step is string => Boolean(step))
  const hasStartedForm = submittedAttempt || Boolean(fullName || email || password)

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

    const phoneError = validateEcuadorMobile(phoneNumber)
    if (phoneError) {
      nextFieldErrors.phone_number = phoneError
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
      if (
        nextFieldErrors.full_name ||
        nextFieldErrors.email ||
        nextFieldErrors.phone_number ||
        nextFieldErrors.password
      ) {
        setClientError(
          nextFieldErrors.full_name ??
            nextFieldErrors.email ??
            nextFieldErrors.phone_number ??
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
          : nextFieldErrors.phone_number
            ? phoneRef.current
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
        phone_number: phoneNumber,
        accept_terms: acceptTerms,
        accept_privacy: acceptPrivacy,
      },
      {
        onSuccess: () => {
          clearRegisterDraft()
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {wasRestored && (
        <p className="rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900">
          Recuperamos lo que estabas llenando. Por seguridad, vuelve a escribir tu contraseña.
        </p>
      )}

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
          const nextValue = event.target.value
          setFullName(nextValue)
          if (clientFieldErrors.full_name) {
            setClientFieldErrors((prev) => ({ ...prev, full_name: validateFullName(nextValue) }))
          }
          if (clientError) setClientError(null)
        }}
        onBlur={() => {
          if (fullName) setClientFieldErrors((prev) => ({ ...prev, full_name: validateFullName(fullName) }))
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
          const nextValue = event.target.value
          setEmail(nextValue)
          if (clientFieldErrors.email) {
            setClientFieldErrors((prev) => ({ ...prev, email: validateEmail(nextValue) }))
          }
          if (clientError) setClientError(null)
        }}
        onBlur={() => {
          if (email) setClientFieldErrors((prev) => ({ ...prev, email: validateEmail(email) }))
        }}
        error={clientFieldErrors.email ?? serverFieldErrors.email}
        required
      />

      <Input
        ref={phoneRef}
        label="Celular (opcional)"
        type="tel"
        name="phone_number"
        autoComplete="tel-national"
        inputMode="numeric"
        placeholder="0991234567"
        hint={ECUADOR_MOBILE_HINT}
        value={phoneNumber}
        onChange={(event) => {
          const nextValue = normalizeEcuadorMobile(event.target.value)
          setPhoneNumber(nextValue)
          if (clientFieldErrors.phone_number) {
            setClientFieldErrors((prev) => ({ ...prev, phone_number: validateEcuadorMobile(nextValue) }))
          }
          if (clientError) setClientError(null)
        }}
        onBlur={() => {
          setClientFieldErrors((prev) => ({ ...prev, phone_number: validateEcuadorMobile(phoneNumber) }))
        }}
        error={clientFieldErrors.phone_number ?? serverFieldErrors.phone_number}
      />

      <div className="space-y-2">
        <PasswordInput
          ref={passwordRef}
          label="Contraseña"
          name="password"
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
          value={password}
          onChange={(event) => {
            const nextValue = event.target.value
            setPassword(nextValue)
            if (clientFieldErrors.password) {
              const nextError = validatePasswordClient(nextValue, { email }).passwordError
              setClientFieldErrors((prev) => ({ ...prev, password: nextError ?? undefined }))
            }
            if (clientError) setClientError(null)
          }}
          onBlur={() => {
            if (password) {
              setClientFieldErrors((prev) => ({
                ...prev,
                password: passwordValidation.passwordError ?? undefined,
              }))
            }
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
            ? 'border-feedback-error/40 bg-feedback-error-bg/60'
            : 'border-line bg-canvas',
        ].join(' ')}
      >
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-700">
          Consentimiento obligatorio (LOPDP)
        </legend>

        <div className="space-y-1">
          <label
            htmlFor={termsId}
            className={[
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-2.5 py-2 text-sm transition-colors',
              termsError
                ? 'border-feedback-error bg-feedback-error-bg text-ink-900'
                : 'border-transparent text-ink-700',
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
                'mt-0.5 h-5 w-5 shrink-0 rounded accent-brand-700 focus:outline-none focus:ring-2',
                termsError
                  ? 'ring-2 ring-feedback-error-bg focus:ring-feedback-error/40'
                  : 'focus:ring-brand-100',
              ].join(' ')}
              required
            />
            <span>
              Acepto los <strong>Términos de Uso</strong> de U-Trade, incluyendo las reglas de
              reservas, ausencias automáticas (strikes) y disputas.
            </span>
          </label>
          {termsError && (
            <p id={termsErrorId} role="alert" className="px-1 text-xs font-medium text-feedback-error">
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
                ? 'border-feedback-error bg-feedback-error-bg text-ink-900'
                : 'border-transparent text-ink-700',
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
                'mt-0.5 h-5 w-5 shrink-0 rounded accent-brand-700 focus:outline-none focus:ring-2',
                privacyError
                  ? 'ring-2 ring-feedback-error-bg focus:ring-feedback-error/40'
                  : 'focus:ring-brand-100',
              ].join(' ')}
              required
            />
            <span>
              Acepto la <strong>Política de Privacidad</strong> y el tratamiento de mis datos
              personales conforme a la LOPDP (Ecuador).
            </span>
          </label>
          {privacyError && (
            <p id={privacyErrorId} role="alert" className="px-1 text-xs font-medium text-feedback-error">
              {privacyError}
            </p>
          )}
        </div>

        <details className="group rounded-lg border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
            Lo esencial de los términos
            <ChevronDownIcon className="h-4 w-4 shrink-0 text-ink-500 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="list-disc space-y-1.5 border-t border-line px-3 py-3 pl-7 text-sm text-ink-700">
            <li>El pago se acuerda con quien vende, fuera de U-Trade.</li>
            <li>Puedes cancelar sin penalización hasta 30 minutos antes de que cierre la venta.</li>
            <li>Si no retiras un pedido, se registra un strike automático. Con 2 strikes en 30 días no podrás reservar durante 7 días.</li>
            <li>Tienes 72 horas para disputar un strike.</li>
            <li>Puedes tener hasta 5 reservas activas al mismo tiempo.</li>
          </ul>
        </details>
      </fieldset>

      {hasStartedForm && missingSteps.length > 0 && (
        <p aria-live="polite" className="flex items-start gap-2 text-sm text-ink-700">
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent-800" />
          <span>Para crear tu cuenta falta {missingStepsFormatter.format(missingSteps)}.</span>
        </p>
      )}

      <Button type="submit" fullWidth size="lg" loading={registerMutation.isPending}>
        {submitLabel}
      </Button>
    </form>
  )
}
