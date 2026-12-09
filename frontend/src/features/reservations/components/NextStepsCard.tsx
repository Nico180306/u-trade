import type { ComponentType, SVGProps } from 'react'

export interface NextStep {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  detail: string
}

export interface NextStepsCardProps {
  title: string
  steps: NextStep[]
}

/** Pasos en orden, con íconos en círculos verdes unidos por una línea fina. */
export function NextStepsCard({ title, steps }: NextStepsCardProps) {
  return (
    <section aria-labelledby="next-steps-title" className="rounded-3xl bg-surface p-5 shadow-soft">
      <h2 id="next-steps-title" className="text-[17px] font-semibold text-ink-900">
        {title}
      </h2>
      <ol className="mt-4">
        {steps.map(({ icon: Icon, title: stepTitle, detail }, index) => (
          <li key={stepTitle} className="relative flex gap-3 pb-5 last:pb-0">
            {index < steps.length - 1 && (
              <span aria-hidden="true" className="absolute top-11 bottom-1 left-5 w-px bg-brand-100" />
            )}
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-[15px] font-semibold text-ink-900">
                <span className="sr-only">Paso {index + 1}: </span>
                {stepTitle}
              </p>
              <p className="mt-0.5 text-sm leading-snug text-ink-500">{detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
