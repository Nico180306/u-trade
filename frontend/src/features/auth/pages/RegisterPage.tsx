import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { BackButton } from '../../../shared/components/BackButton'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { AuthModeTabs } from '../components/AuthModeTabs'
import { RegisterForm } from '../components/RegisterForm'
import { useCurrentUser } from '../hooks'

interface RegisterLocationState {
  from?: string
}

export function RegisterPage() {
  usePageTitle('Crear cuenta')
  const navigate = useNavigate()
  const location = useLocation()
  const { data: user } = useCurrentUser()

  const from = (location.state as RegisterLocationState | null)?.from
  const redirectTarget = typeof from === 'string' && from.startsWith('/') ? from : '/profile'

  if (user) {
    return <Navigate to={user.is_email_verified ? redirectTarget : '/verify-email'} state={{ from: redirectTarget }} replace />
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <BackButton to="/" label="Inicio" ariaLabel="Volver al inicio" />

      <section className="rounded-3xl bg-surface p-5 shadow-soft">
        <AuthModeTabs activeMode="register" />

        <div className="mt-5">
          <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Crear cuenta</h1>
          <p className="mt-1 text-sm text-ink-700">
            Regístrate con tu correo personal o institucional para reservar productos en el campus.
          </p>
        </div>

        <div className="mt-5">
          <RegisterForm
            onSuccess={(createdUser) => {
              if (!createdUser.is_email_verified) {
                navigate('/verify-email', { replace: true, state: { from: redirectTarget } })
              } else {
                navigate(redirectTarget, { replace: true })
              }
            }}
          />
        </div>

        <p className="mt-5 text-center text-sm text-ink-700">
          ¿Ya tienes cuenta?{' '}
          <Link
            to="/login"
            state={location.state}
            className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
          >
            Iniciar sesión
          </Link>
        </p>
      </section>
    </div>
  )
}
