import { Link, Navigate, useNavigate } from 'react-router-dom'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { RegisterForm } from '../components/RegisterForm'
import { useCurrentUser } from '../hooks'

export function RegisterPage() {
  usePageTitle('Crear cuenta')
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()

  if (user) {
    return <Navigate to="/profile" replace />
  }

  return (
    <section className="mx-auto max-w-md rounded-3xl bg-surface p-5 shadow-soft">
      <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Crear cuenta</h1>
      <p className="mt-1 text-sm text-ink-700">
        Regístrate con tu correo personal o institucional para reservar productos en el campus.
      </p>

      <div className="mt-5">
        <RegisterForm onSuccess={() => navigate('/profile', { replace: true })} />
      </div>

      <p className="mt-5 text-center text-sm text-ink-700">
        ¿Ya tienes cuenta?{' '}
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center font-semibold text-ink-900 underline underline-offset-4"
        >
          Iniciar sesión
        </Link>
      </p>
    </section>
  )
}
