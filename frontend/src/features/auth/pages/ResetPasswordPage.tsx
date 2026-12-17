import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Button, PasswordInput } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { PasswordRequirements } from '../components/PasswordRequirements'
import { usePasswordResetConfirm } from '../hooks'
import { validatePasswordClient } from '../utils/passwordValidation'
import { buttonClassName } from '../../../shared/components/buttonClassName'

export function ResetPasswordPage() {
  usePageTitle('Nueva contraseña')
  const [searchParams] = useSearchParams()
  const uid = searchParams.get('uid')?.trim() ?? ''
  const token = searchParams.get('token')?.trim() ?? ''

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submittedAttempt, setSubmittedAttempt] = useState(false)
  const [clientError, setClientError] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)

  const confirmMutation = usePasswordResetConfirm()
  const fieldErrors = getFieldErrors(confirmMutation.error)
  const passwordValidation = validatePasswordClient(newPassword, { confirmPassword })

  const hasValidParams = uid.length > 0 && token.length > 0

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmittedAttempt(true)
    setClientError(null)

    if (!passwordValidation.isValid) {
      setClientError(
        passwordValidation.passwordError ??
          passwordValidation.confirmError ??
          'Revisa los requisitos de tu nueva contraseña.',
      )
      return
    }

    confirmMutation.mutate(
      { uid, token, new_password: newPassword },
      {
        onSuccess: () => {
          setCompleted(true)
        },
      },
    )
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <BackButton to="/login" label="Iniciar sesión" ariaLabel="Volver a iniciar sesión" />
      <section className="rounded-3xl bg-surface p-5 shadow-soft">
      <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
        Establecer nueva contraseña
      </h1>
      <p className="mt-1 text-sm text-ink-700">
        Elige una nueva contraseña segura para recuperar el acceso a tu cuenta.
      </p>

      {!hasValidParams ? (
        <div className="mt-5 space-y-4">
          <Alert variant="error" title="Enlace incompleto o inválido">
            Faltan parámetros de verificación en el enlace. Solicita un nuevo correo de
            recuperación.
          </Alert>
          <Link
            to="/forgot-password"
            className={buttonClassName({ variant: 'primary', fullWidth: true })}
          >
            Solicitar nuevo enlace
          </Link>
        </div>
      ) : completed ? (
        <div className="mt-5 space-y-4">
          <Alert variant="success" title="Contraseña actualizada">
            Tu contraseña ha sido restablecida correctamente y tus sesiones anteriores fueron
            cerradas por seguridad.
          </Alert>
          <Link
            to="/login"
            className={buttonClassName({ variant: 'primary', size: 'lg', fullWidth: true })}
          >
            Iniciar sesión ahora
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          {(clientError || confirmMutation.isError) && (
            <Alert variant="error">
              {clientError ?? getErrorMessage(confirmMutation.error)}
            </Alert>
          )}

          <PasswordInput
            label="Nueva contraseña"
            name="new_password"
            autoComplete="new-password"
            placeholder="Mínimo 8 caracteres"
            value={newPassword}
            onChange={(event) => {
              setNewPassword(event.target.value)
              if (clientError) setClientError(null)
            }}
            error={
              (submittedAttempt ? passwordValidation.passwordError : null) ??
              fieldErrors.new_password ??
              fieldErrors.password
            }
            required
          />

          <PasswordInput
            label="Confirmar nueva contraseña"
            name="confirm_password"
            autoComplete="new-password"
            placeholder="Repite tu nueva contraseña"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value)
              if (clientError) setClientError(null)
            }}
            error={submittedAttempt ? (passwordValidation.confirmError ?? undefined) : undefined}
            required
          />

          <PasswordRequirements
            rules={passwordValidation.rules}
            hasValue={newPassword.length > 0 || confirmPassword.length > 0}
            showErrors={submittedAttempt}
          />

          <Button type="submit" fullWidth size="lg" loading={confirmMutation.isPending}>
            Guardar nueva contraseña
          </Button>
        </form>
      )}
      </section>
    </div>
  )
}
