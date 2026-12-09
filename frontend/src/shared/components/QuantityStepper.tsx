import { MinusIcon, PlusIcon } from './icons'

export interface QuantityStepperProps {
  value: number
  min: number
  max: number
  itemName: string
  disabled?: boolean
  onChange: (nextValue: number) => void
}

export function QuantityStepper({ value, min, max, itemName, disabled = false, onChange }: QuantityStepperProps) {
  const buttonClass =
    'inline-flex h-11 w-11 cursor-pointer items-center justify-center text-ink-900 transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:text-ink-500/40 disabled:hover:bg-transparent'

  return (
    <div
      role="group"
      aria-label={`Cantidad de ${itemName}`}
      className="inline-flex items-center rounded-xl border border-line bg-surface"
    >
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={disabled || value <= min}
        aria-label={`Quitar una unidad de ${itemName}`}
        className={`${buttonClass} rounded-l-xl`}
      >
        <MinusIcon className="h-4 w-4" />
      </button>
      <span aria-live="polite" className="min-w-9 text-center text-base font-semibold text-ink-900 tabular-nums">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= max}
        aria-label={`Agregar una unidad de ${itemName}`}
        className={`${buttonClass} rounded-r-xl`}
      >
        <PlusIcon className="h-4 w-4" />
      </button>
    </div>
  )
}
