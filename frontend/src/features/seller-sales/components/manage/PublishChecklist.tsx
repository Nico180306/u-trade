import type { CSSProperties, ReactNode } from 'react'
import { CheckIcon, RocketIcon } from '../../../../shared/components/icons'

export interface ChecklistStep {
  key: string
  label: string
  done: boolean
  /** Frase para "Te falta: …" cuando el paso no está listo. */
  missingText: string
}

export interface PublishChecklistProps {
  steps: ChecklistStep[]
  publishing: boolean
  onPublish: () => void
  /** Aviso breve dentro de la tarjeta (ej. venta duplicada). */
  notice?: ReactNode
  /** Error del intento de publicar. */
  error?: string | null
  className?: string
  style?: CSSProperties
}

/** Lista de lo necesario para publicar, con progreso y el botón "Publicar venta". */
export function PublishChecklist({ steps, publishing, onPublish, notice, error, className = '', style }: PublishChecklistProps) {
  const doneCount = steps.filter((step) => step.done).length
  const ready = doneCount === steps.length
  const missing = steps.filter((step) => !step.done).map((step) => step.missingText)

  return (
    <section aria-labelledby="publish-checklist-title" style={style} className={`rounded-3xl bg-surface p-5 shadow-soft ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="publish-checklist-title" className="text-[17px] font-semibold text-ink-900">
          {ready ? 'Lista para publicar' : 'Antes de publicar'}
        </h2>
        <span className="text-xs font-semibold text-ink-500 tabular-nums">
          {doneCount} de {steps.length} listo{doneCount === 1 ? '' : 's'}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Avance para publicar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
      >
        <span
          className="block h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-out"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>

      <ul className="mt-4 space-y-3">
        {steps.map((step) => (
          <li key={step.key} className="flex items-center gap-3">
            {step.done ? (
              <span className="check-pop flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
                <CheckIcon aria-hidden="true" className="h-4 w-4" />
              </span>
            ) : (
              <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-full border-2 border-line-strong bg-surface" />
            )}
            <span className={`text-[15px] ${step.done ? 'text-ink-900' : 'font-medium text-ink-700'}`}>
              {step.label}
              <span className="sr-only">{step.done ? ' (listo)' : ' (pendiente)'}</span>
            </span>
          </li>
        ))}
      </ul>

      {notice && <div className="mt-4">{notice}</div>}

      <button
        type="button"
        aria-disabled={!ready || undefined}
        aria-busy={publishing || undefined}
        aria-describedby={!ready ? 'publish-missing' : undefined}
        disabled={publishing}
        onClick={() => {
          if (ready) onPublish()
        }}
        className={[
          'mt-5 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-base font-semibold transition duration-150',
          ready ? 'cursor-pointer bg-brand-700 text-white hover:bg-brand-900 active:scale-[0.98]' : 'cursor-not-allowed bg-line text-ink-500',
          publishing ? 'cursor-wait' : '',
        ].join(' ')}
      >
        {publishing ? (
          <>
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Publicando...
          </>
        ) : (
          <>
            <RocketIcon aria-hidden="true" className="h-5 w-5" />
            Publicar venta
          </>
        )}
      </button>

      {!ready && (
        <p id="publish-missing" className="mt-2 text-center text-[13px] text-ink-500">
          Te falta: {missing.join(' y ')}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-center text-[13px] font-medium text-feedback-error">
          {error}
        </p>
      )}
    </section>
  )
}
