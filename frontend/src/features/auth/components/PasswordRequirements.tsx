import type { PasswordRuleCheck } from '../utils/passwordValidation'

export interface PasswordRequirementsProps {
  rules: PasswordRuleCheck[]
  showErrors?: boolean
  hasValue: boolean
  id?: string
}

export function PasswordRequirements({
  rules,
  showErrors = false,
  hasValue,
  id,
}: PasswordRequirementsProps) {
  return (
    <div
      id={id}
      className="rounded-xl border border-line bg-canvas px-3.5 py-2.5"
      aria-label="Requisitos de contraseña"
    >
      <p className="text-xs font-semibold text-ink-900">Requisitos de contraseña</p>
      <ul className="mt-1.5 space-y-1 text-xs">
        {rules.map((rule) => {
          const isError = !rule.satisfied && (showErrors || hasValue)
          const statusSymbol = rule.satisfied ? '✓' : isError ? '✕' : '•'
          const statusLabel = rule.satisfied
            ? 'Cumplido'
            : isError
              ? 'Pendiente o inválido'
              : 'Pendiente'

          return (
            <li
              key={rule.id}
              className={[
                'flex items-start gap-2 leading-snug',
                rule.satisfied
                  ? 'font-medium text-feedback-success'
                  : isError
                    ? 'font-medium text-feedback-error'
                    : 'text-ink-700',
              ].join(' ')}
            >
              <span aria-hidden="true" className="w-3.5 shrink-0 text-center font-bold">
                {statusSymbol}
              </span>
              <span>
                <span className="sr-only">{statusLabel}: </span>
                {rule.label}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
