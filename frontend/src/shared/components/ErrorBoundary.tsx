import { Component, type ReactNode } from 'react'
import { buttonClassName } from './buttonClassName'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8 text-ink-900">
          <section className="w-full max-w-md rounded-3xl bg-surface p-5 text-center shadow-soft">
            <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Algo salió mal</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-700">
              Ocurrió un error inesperado. Puedes recargar la página o volver al inicio.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={buttonClassName({ variant: 'primary' })}
              >
                Recargar página
              </button>
              <a
                href="/"
                className={buttonClassName({ variant: 'secondary' })}
              >
                Ir al inicio
              </a>
            </div>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}
