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
  const circleClass =
    'inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:active:scale-100'

  return (
    <div role="group" aria-label={`Cantidad de ${itemName}`} className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={disabled || value <= min}
        aria-label={`Quitar una unidad de ${itemName}`}
        className={`${circleClass} bg-canvas text-ink-900 ring-1 ring-line-strong hover:bg-line disabled:text-ink-500/40 disabled:ring-0 disabled:hover:bg-canvas`}
      >
        <MinusIcon className="h-4 w-4" />
      </button>
      <span aria-live="polite" className="min-w-6 text-center text-base font-semibold text-ink-900 tabular-nums">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= max}
        aria-label={`Agregar una unidad de ${itemName}`}
        className={`${circleClass} bg-brand-solid text-white hover:bg-brand-solid-hover disabled:bg-line disabled:text-ink-500`}
      >
        <PlusIcon className="h-4 w-4" />
      </button>
    </div>
  )
}
