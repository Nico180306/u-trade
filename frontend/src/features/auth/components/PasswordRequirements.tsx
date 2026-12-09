import { CheckIcon, DotIcon, XIcon } from '../../../shared/components/icons'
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
    <div id={id} className="rounded-xl bg-canvas px-3.5 py-2.5" aria-label="Requisitos de contraseña">
      <p className="text-xs font-semibold text-ink-900">Tu contraseña necesita</p>
      <ul className="mt-1.5 space-y-1 text-xs">
        {rules.map((rule) => {
          const isError = !rule.satisfied && (showErrors || hasValue)
          const statusLabel = rule.satisfied ? 'Cumplido' : isError ? 'Falta' : 'Pendiente'
          const StatusIcon = rule.satisfied ? CheckIcon : isError ? XIcon : DotIcon

          return (
            <li
              key={rule.id}
              className={[
                'flex items-center gap-2 leading-snug transition-colors',
                rule.satisfied
                  ? 'font-medium text-feedback-success'
                  : isError
                    ? 'font-medium text-feedback-error'
                    : 'text-ink-700',
              ].join(' ')}
            >
              <StatusIcon className="h-3.5 w-3.5 shrink-0" />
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
