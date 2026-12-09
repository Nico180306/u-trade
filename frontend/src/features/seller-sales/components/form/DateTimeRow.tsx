import { useId } from 'react'
import { CalendarIcon, ClockIcon } from '../../../../shared/components/icons'

export interface DateTimeRowProps {
  label: string
  date: string
  time: string
  onDateChange: (value: string) => void
  onTimeChange: (value: string) => void
  onBlur?: () => void
  /** Error (rojo) o aviso (ámbar) bajo la fila. */
  error?: string
  warning?: string
  disabled?: boolean
  name: string
}

// El ícono nativo del selector se vuelve invisible y cubre todo el campo: tocar en cualquier parte lo abre
// y su espacio queda para el texto (antes "12/09/2026" y "01:00 AM" se cortaban a 360 px).
const CONTROL = [
  'relative h-[52px] w-full min-w-0 rounded-2xl border bg-surface pr-2 pl-9 text-base text-ink-900 transition-colors focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-500',
  '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0',
].join(' ')

/** Fecha y hora lado a lado con los selectores nativos del teléfono. */
export function DateTimeRow({ label, date, time, onDateChange, onTimeChange, onBlur, error, warning, disabled, name }: DateTimeRowProps) {
  const id = useId()
  const messageId = `${id}-message`
  const state = error
    ? 'border-feedback-error focus:border-feedback-error focus:ring-feedback-error'
    : 'border-line-strong focus:border-brand-500 focus:ring-brand-500'

  return (
    <fieldset className="space-y-1.5" aria-describedby={error || warning ? messageId : undefined}>
      <legend className="mb-1.5 text-sm font-semibold text-ink-900">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-2">
        <div className="relative">
          <label htmlFor={`${id}-date`} className="sr-only">
            {label}: fecha
          </label>
          <CalendarIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 z-10 h-[18px] w-[18px] -translate-y-1/2 text-ink-500" />
          <input
            id={`${id}-date`}
            name={`${name}_date`}
            type="date"
            value={date}
            disabled={disabled}
            onChange={(event) => onDateChange(event.target.value)}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            className={`${CONTROL} ${state}`}
          />
        </div>
        <div className="relative">
          <label htmlFor={`${id}-time`} className="sr-only">
            {label}: hora
          </label>
          <ClockIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 z-10 h-[18px] w-[18px] -translate-y-1/2 text-ink-500" />
          <input
            id={`${id}-time`}
            name={`${name}_time`}
            type="time"
            value={time}
            disabled={disabled}
            onChange={(event) => onTimeChange(event.target.value)}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            className={`${CONTROL} ${state}`}
          />
        </div>
      </div>
      <div id={messageId} aria-live="polite">
        {error ? (
          <p className="text-[13px] font-medium text-feedback-error">{error}</p>
        ) : warning ? (
          <p className="text-[13px] font-medium text-accent-800">{warning}</p>
        ) : null}
      </div>
    </fieldset>
  )
}
