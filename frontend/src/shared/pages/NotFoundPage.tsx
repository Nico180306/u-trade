import { Link } from 'react-router-dom'
import { usePageTitle } from '../hooks/usePageTitle'

export function NotFoundPage() {
  usePageTitle('Página no encontrada')
  return (
    <section className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
      <h1 className="text-xl font-bold tracking-tight text-slate-900">Página no encontrada</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        No encontramos la página que buscas. Vuelve a las ventas disponibles hoy.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      >
        Volver a Ventas de hoy
      </Link>
    </section>
  )
}
