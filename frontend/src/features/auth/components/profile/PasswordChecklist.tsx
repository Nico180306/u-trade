import { CheckCircleIcon } from '../../../../shared/components/icons'
import type { PasswordRuleCheck } from '../../utils/passwordValidation'

export interface PasswordChecklistProps {
  rules: PasswordRuleCheck[]
}

/** Requisitos que se van marcando en verde mientras escribe. Nunca se pintan de rojo. */
export function PasswordChecklist({ rules }: PasswordChecklistProps) {
  return (
    <ul aria-label="Requisitos de la nueva contraseña" className="space-y-2">
      {rules.map((rule) => (
        <li key={rule.id} className="flex items-center gap-2.5 text-sm">
          {rule.satisfied ? (
            <CheckCircleIcon aria-hidden="true" className="check-pop h-5 w-5 shrink-0 text-brand-500" />
          ) : (
            <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border-2 border-line-strong" />
          )}
          <span className={rule.satisfied ? 'text-ink-900' : 'text-ink-700'}>
            {rule.label}
            <span className="sr-only">{rule.satisfied ? ' (cumplido)' : ' (pendiente)'}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
