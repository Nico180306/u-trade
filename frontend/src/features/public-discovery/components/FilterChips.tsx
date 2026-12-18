import { FadeScrollRow } from '../../../shared/components/FadeScrollRow'

export interface FilterChipOption {
  key: string
  label: string
  /** Contador opcional, como texto pequeño dentro del chip. */
  count?: number
  selected: boolean
  onToggle: () => void
}

export interface FilterChipsProps {
  label: string
  options: FilterChipOption[]
}

/** Fila de chips con scroll horizontal; el chip activo va en verde sólido. */
export function FilterChips({ label, options }: FilterChipsProps) {
  return (
    <FadeScrollRow label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={option.selected}
          onClick={option.onToggle}
          className={[
            'inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap',
            'transition duration-150 active:scale-[0.97]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
            option.selected ? 'bg-brand-solid text-white' : 'bg-surface text-ink-700 shadow-xs ring-1 ring-line hover:ring-ink-500/40',
          ].join(' ')}
        >
          {option.label}
          {option.count !== undefined && (
            <span className={`ml-1.5 text-xs font-medium tabular-nums ${option.selected ? 'text-white/85' : 'text-ink-500'}`}>
              {option.count}
            </span>
          )}
        </button>
      ))}
    </FadeScrollRow>
  )
}
