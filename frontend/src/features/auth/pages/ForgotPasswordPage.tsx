import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Input } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { usePasswordResetRequest } from '../hooks'
import { isValidEmailFormat } from '../utils/passwordValidation'
import { buttonClassName } from '../../../shared/components/buttonClassName'

export function ForgotPasswordPage() {
  usePageTitle('Recuperar contraseña')
  const [email, setEmail] = useState('')
  const [clientEmailError, setClientEmailError] = useState<string | undefined>()
  const [submitted, setSubmitted] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)

  const resetRequestMutation = usePasswordResetRequest()
  const fieldErrors = getFieldErrors(resetRequestMutation.error)
  const emailError = clientEmailError ?? fieldErrors.email
  const showGeneralServerAlert = resetRequestMutation.isError && !fieldErrors.email

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setClientEmailError('Ingresa tu correo electrónico registrado para continuar.')
      emailRef.current?.focus()
      return
    }
    if (!isValidEmailFormat(trimmedEmail)) {
      setClientEmailError('Ingresa un correo electrónico válido con formato usuario@dominio.com.')
      emailRef.current?.focus()
      return
    }

    setClientEmailError(undefined)
    resetRequestMutation.mutate(
      { email: trimmedEmail },
      {
        onSuccess: () => {
          setSubmitted(true)
        },
      },
    )
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <BackButton to="/login" label="Iniciar sesión" ariaLabel="Volver a iniciar sesión" />
      <section className="rounded-3xl bg-surface p-5 shadow-soft">
      <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Recuperar contraseña</h1>
      <p className="mt-1 text-sm text-ink-700">
        Ingresa tu correo electrónico y te enviaremos un enlace para elegir una nueva contraseña.
      </p>

      {submitted ? (
        <div className="mt-5 space-y-4">
          <Alert variant="success" title="Revisa tu bandeja de entrada">
            Si existe una cuenta activa asociada a <strong>{email.trim()}</strong>, recibirás un
            correo con el enlace de restablecimiento en los próximos minutos.
          </Alert>
          <Link
            to="/login"
            className={buttonClassName({ variant: 'secondary', fullWidth: true })}
          >
            Volver a iniciar sesión
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          {showGeneralServerAlert && (
            <Alert variant="error">{getErrorMessage(resetRequestMutation.error)}</Alert>
          )}

          <Input
            ref={emailRef}
            label="Correo electrónico"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            placeholder="tu@correo.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              if (clientEmailError) setClientEmailError(undefined)
              if (resetRequestMutation.isError) resetRequestMutation.reset()
            }}
            error={emailError}
            required
          />

          <Button type="submit" fullWidth size="lg" loading={resetRequestMutation.isPending}>
            Enviar enlace de recuperación
          </Button>
        </form>
      )}

      {!submitted && (
        <p className="mt-5 text-center text-sm text-ink-700">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center font-semibold text-ink-900 underline underline-offset-4"
          >
            Volver a iniciar sesión
          </Link>
        </p>
      )}
      </section>
    </div>
  )
}
