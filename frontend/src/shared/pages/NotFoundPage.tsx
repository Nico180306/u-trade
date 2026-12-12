import { Link } from 'react-router-dom'
import { buttonClassName } from '../components/buttonClassName'
import { usePageTitle } from '../hooks/usePageTitle'

export function NotFoundPage() {
  usePageTitle('Página no encontrada')
  return (
    <section className="mx-auto max-w-md rounded-3xl bg-surface p-5 shadow-soft text-center">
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
  )
}
