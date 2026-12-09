import { useId } from 'react'
import { FieldMessage } from '../form/FormFields'
import { CONTROL, CONTROL_STATE, LABEL } from '../form/fieldStyles'

export interface PriceFieldProps {
  label: string
  name: string
  value: string
  onValueChange: (value: string) => void
  onBlur?: () => void
  error?: string
  hint?: string
  disabled?: boolean
}

/** Precio en dólares con "$" fijo a la izquierda y teclado decimal. Acepta coma o punto. */
export function PriceField({ label, name, value, onValueChange, onBlur, error, hint, disabled = false }: PriceFieldProps) {
  const id = useId()
  const messageId = `${id}-message`

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-base font-semibold text-ink-700">
          $
        </span>
        <input
          id={id}
          name={name}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          placeholder="0,00"
          value={value}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(event) => onValueChange(event.target.value.replace(/[^\d.,]/g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={[CONTROL, CONTROL_STATE(error), 'h-[52px] pr-4 pl-9 tabular-nums'].join(' ')}
        />
      </div>
      <FieldMessage id={messageId} error={error} hint={hint} />
    </div>
  )
}
