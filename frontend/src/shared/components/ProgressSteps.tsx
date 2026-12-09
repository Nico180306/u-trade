export interface ProgressStepsProps {
  steps: readonly string[]
  /** Índice del paso actual; con steps.length todos quedan completados. */
  currentIndex: number
  label: string
}

export function ProgressSteps({ steps, currentIndex, label }: ProgressStepsProps) {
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
