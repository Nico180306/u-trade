import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { BackButton } from '../../../shared/components/BackButton'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { AuthModeTabs } from '../components/AuthModeTabs'
import { LoginForm } from '../components/LoginForm'
import { useCurrentUser } from '../hooks'

interface LoginLocationState {
  from?: string
}

export function LoginPage() {
  usePageTitle('Iniciar sesión')
  const navigate = useNavigate()
  const location = useLocation()
  const { data: user } = useCurrentUser()

  const from = (location.state as LoginLocationState | null)?.from
  const redirectTarget = typeof from === 'string' && from.startsWith('/') ? from : '/profile'

  if (user) {
    return <Navigate to={redirectTarget} replace />
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <BackButton to="/" label="Inicio" ariaLabel="Volver al inicio" />

      <section className="rounded-3xl bg-surface p-5 shadow-soft">
        <AuthModeTabs activeMode="login" />

        <div className="mt-5">
          <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Iniciar sesión</h1>
          <p className="mt-1 text-sm text-ink-700">
            Accede con tu correo registrado para gestionar tus reservas y tu perfil.
          </p>
        </div>

        <div className="mt-5">
          <LoginForm onSuccess={() => navigate(redirectTarget, { replace: true })} />
        </div>

        <p className="mt-5 text-center text-sm text-ink-700">
          ¿Aún no tienes cuenta?{' '}
          <Link
            to="/register"
            state={location.state}
            className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
          >
            Crear cuenta
          </Link>
        </p>
      </section>
    </div>
  )
}
