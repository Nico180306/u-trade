import { Link } from 'react-router-dom'
import { buttonClassName } from '../components/buttonClassName'
import { usePageTitle } from '../hooks/usePageTitle'

export function NotFoundPage() {
  usePageTitle('Página no encontrada')
  return (
    <section className="mx-auto max-w-md rounded-3xl border border-line bg-surface p-6 text-center shadow-soft">
      <h1 className="font-display text-2xl font-bold tracking-tight text-ink-900">Página no encontrada</h1>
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
