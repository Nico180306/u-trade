import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Input } from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { useLogin } from '../hooks'
import { isValidEmailFormat } from '../utils/passwordValidation'

export interface LoginFormProps {
  onSuccess?: () => void
  onNavigateAway?: () => void
  submitLabel?: string
}

interface LoginFieldErrors {
  email?: string
  password?: string
}

export function LoginForm({
  onSuccess,
  onNavigateAway,
  submitLabel = 'Iniciar sesión',
}: LoginFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [clientErrors, setClientErrors] = useState<LoginFieldErrors>({})

  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const loginMutation = useLogin()
  const serverFieldErrors = getFieldErrors(loginMutation.error)

  const emailError = clientErrors.email ?? serverFieldErrors.email
  const passwordError = clientErrors.password ?? serverFieldErrors.password
  const hasServerFieldErrors = Boolean(serverFieldErrors.email || serverFieldErrors.password)
  const showGeneralServerAlert = loginMutation.isError && !hasServerFieldErrors

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedEmail = email.trim()
    const nextErrors: LoginFieldErrors = {}

    if (!trimmedEmail) {
      nextErrors.email =
        'Ingresa tu correo electrónico registrado (por ejemplo, tu.correo@uisek.edu.ec).'
    } else if (!isValidEmailFormat(trimmedEmail)) {
      nextErrors.email =
        'Ingresa un correo electrónico válido con formato usuario@dominio.com.'
    }

    if (!password) {
      nextErrors.password = 'Ingresa tu contraseña para continuar.'
    }

    if (nextErrors.email || nextErrors.password) {
      setClientErrors(nextErrors)
      if (loginMutation.isError) {
        loginMutation.reset()
      }
      if (nextErrors.email) {
        emailRef.current?.focus()
      } else {
        passwordRef.current?.focus()
      }
      return
    }

    setClientErrors({})
    loginMutation.mutate(
      { email: trimmedEmail, password },
      {
        onSuccess: () => {
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {showGeneralServerAlert && (
        <Alert variant="error">{getErrorMessage(loginMutation.error)}</Alert>
      )}

      <Input
        ref={emailRef}
        label="Correo electrónico"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        placeholder="tu.correo@uisek.edu.ec"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
          if (clientErrors.email) {
            setClientErrors((prev) => ({ ...prev, email: undefined }))
          }
          if (loginMutation.isError) {
            loginMutation.reset()
          }
        }}
        error={emailError}
        required
      />

      <Input
        ref={passwordRef}
        label="Contraseña"
        type="password"
        name="password"
        autoComplete="current-password"
        placeholder="Ingresa tu contraseña"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value)
          if (clientErrors.password) {
            setClientErrors((prev) => ({ ...prev, password: undefined }))
          }
          if (loginMutation.isError) {
            loginMutation.reset()
          }
        }}
        error={passwordError}
        required
      />

      <div className="flex justify-end">
        <Link
          to="/forgot-password"
          onClick={onNavigateAway}
          className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-slate-700 underline underline-offset-4 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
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
