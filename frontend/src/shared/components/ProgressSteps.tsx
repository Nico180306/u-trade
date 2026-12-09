export interface ProgressStepsProps {
  steps: readonly string[]
  /** Índice del paso actual; con steps.length todos quedan completados. */
  currentIndex: number
  label: string
  variant?: 'full' | 'compact'
}

export function ProgressSteps({ steps, currentIndex, label, variant = 'full' }: ProgressStepsProps) {
  if (variant === 'compact') {
    const stepNumber = Math.min(currentIndex + 1, steps.length)
    const currentLabel = steps[Math.min(currentIndex, steps.length - 1)]
    return (
      <div>
        <p className="text-xs text-ink-500">
          Paso {stepNumber} de {steps.length} · <span className="font-semibold text-ink-700">{currentLabel}</span>
        </p>
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={stepNumber}
          aria-valuetext={`Paso ${stepNumber} de ${steps.length}: ${currentLabel}`}
          className="mt-1.5 flex gap-1"
        >
          {steps.map((step, index) => (
            <span
              key={step}
              className={`h-1 flex-1 rounded-full transition-colors duration-300 ${index < stepNumber ? 'bg-brand-500' : 'bg-line'}`}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <ol aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((step, index) => {
        const isDone = index < currentIndex
        const isCurrent = index === currentIndex

        return (
          <li key={step} aria-current={isCurrent ? 'step' : undefined} className="min-w-0">
            <span className="block h-1.5 overflow-hidden rounded-full bg-line">
              <span
                className={[
                  'block h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-out',
                  isDone ? 'w-full' : isCurrent ? 'progress-current w-1/2' : 'w-0',
                ].join(' ')}
              />
            </span>
            <span
              className={[
                'mt-1.5 block text-[11px] leading-tight',
                isCurrent ? 'font-semibold text-ink-900' : isDone ? 'text-ink-700' : 'text-ink-500',
              ].join(' ')}
            >
              {step}
              <span className="sr-only">
                {isDone ? ' (completado)' : isCurrent ? ' (paso actual)' : ' (pendiente)'}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
