import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Input, PasswordInput } from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { useLogin } from '../hooks'
import { validateEmail, validateRequiredPassword } from '../utils/fieldValidation'

export interface LoginFormProps {
  onSuccess?: () => void
  onNavigateAway?: () => void
  submitLabel?: string
}

export function LoginForm({
  onSuccess,
  onNavigateAway,
  submitLabel = 'Iniciar sesión',
}: LoginFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [clientFieldErrors, setClientFieldErrors] = useState<{ email?: string; password?: string }>({})
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const loginMutation = useLogin()
  const fieldErrors = getFieldErrors(loginMutation.error)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = { email: validateEmail(email), password: validateRequiredPassword(password) }
    setClientFieldErrors(nextErrors)
    if (nextErrors.email || nextErrors.password) {
      const firstInvalidField = nextErrors.email ? emailRef.current : passwordRef.current
      firstInvalidField?.focus()
      return
    }
    loginMutation.mutate(
      { email: email.trim(), password },
      {
        onSuccess: () => {
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {loginMutation.isError && (
        <Alert variant="error">{getErrorMessage(loginMutation.error)}</Alert>
      )}

      <Input
        label="Correo electrónico"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        placeholder="tu.correo@uisek.edu.ec"
        ref={emailRef}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
          if (clientFieldErrors.email) {
            setClientFieldErrors((prev) => ({ ...prev, email: validateEmail(event.target.value) }))
          }
        }}
        onBlur={() => {
          if (email) setClientFieldErrors((prev) => ({ ...prev, email: validateEmail(email) }))
        }}
        error={clientFieldErrors.email ?? fieldErrors.email}
        required
      />

      <PasswordInput
        label="Contraseña"
        name="password"
        autoComplete="current-password"
        placeholder="Ingresa tu contraseña"
        ref={passwordRef}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value)
          if (clientFieldErrors.password) {
            setClientFieldErrors((prev) => ({
              ...prev,
              password: validateRequiredPassword(event.target.value),
            }))
          }
        }}
        error={clientFieldErrors.password ?? fieldErrors.password}
        required
      />

      <div className="flex justify-end">
        <Link
          to="/forgot-password"
          onClick={onNavigateAway}
          className="inline-flex min-h-11 items-center text-sm font-medium text-ink-700 underline underline-offset-4 hover:text-ink-900"
        >
          ¿Olvidaste tu contraseña?
        </Link>
      </div>

      <Button type="submit" fullWidth size="lg" loading={loginMutation.isPending}>
        {submitLabel}
      </Button>
    </form>
  )
}
