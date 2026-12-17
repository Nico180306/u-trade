import { Link } from 'react-router-dom'
import { BackButton } from '../components/BackButton'
import { buttonClassName } from '../components/buttonClassName'
import { usePageTitle } from '../hooks/usePageTitle'

export function NotFoundPage() {
  usePageTitle('Página no encontrada')
  return (
    <div className="mx-auto max-w-md space-y-4">
      <BackButton to="/" label="Inicio" ariaLabel="Volver al inicio" />
      <section className="rounded-3xl bg-surface p-5 text-center shadow-soft">
        <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Página no encontrada</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-700">
          No encontramos la página que buscas. Vuelve a las ventas disponibles hoy.
        </p>
        <Link
          to="/"
          className={buttonClassName({ variant: 'primary', fullWidth: true, className: 'mt-6' })}
        >
          Volver a Ventas de hoy
        </Link>
      </section>
    </div>
  )
}
