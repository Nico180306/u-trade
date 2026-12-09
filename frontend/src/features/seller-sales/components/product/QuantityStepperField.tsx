import { useId } from 'react'
import { MinusIcon, PlusIcon } from '../../../../shared/components/icons'
import { FieldMessage } from '../form/FormFields'
import { CONTROL, CONTROL_STATE, LABEL } from '../form/fieldStyles'

export interface QuantityStepperFieldProps {
  label: string
  name: string
  /** Texto del campo (se puede escribir); los botones suman o restan 1. */
  value: string
  min?: number
  onValueChange: (value: string) => void
  onBlur?: () => void
  error?: string
  hint?: string
  disabled?: boolean
}

const STEP_BUTTON =
  'flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition duration-150 active:scale-95 disabled:cursor-not-allowed'

/** Número entero con botones − y + a los lados; teclado numérico al escribir. */
export function QuantityStepperField({
  label,
  name,
  value,
  min = 1,
  onValueChange,
  onBlur,
  error,
  hint,
  disabled = false,
}: QuantityStepperFieldProps) {
  const id = useId()
  const messageId = `${id}-message`
  const parsed = Number.parseInt(value, 10)
  const current = Number.isFinite(parsed) ? parsed : 0

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`Restar 1 a ${label.toLowerCase()}`}
          disabled={disabled || current <= min}
          onClick={() => onValueChange(String(Math.max(min, current - 1)))}
          className={`${STEP_BUTTON} bg-canvas text-ink-900 hover:bg-line disabled:text-ink-500/50 disabled:hover:bg-canvas`}
        >
          <MinusIcon aria-hidden="true" className="h-4 w-4" />
        </button>
        <input
          id={id}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(event) => onValueChange(event.target.value.replace(/\D/g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={[CONTROL, CONTROL_STATE(error), 'h-[52px] min-w-0 px-2 text-center font-semibold tabular-nums'].join(' ')}
        />
        <button
          type="button"
          aria-label={`Sumar 1 a ${label.toLowerCase()}`}
          disabled={disabled}
          onClick={() => onValueChange(String(Math.max(min, current + 1)))}
          className={`${STEP_BUTTON} bg-brand-50 text-brand-700 hover:bg-brand-100 disabled:text-ink-500/50`}
        >
          <PlusIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      <FieldMessage id={messageId} error={error} hint={hint} />
    </div>
  )
}
