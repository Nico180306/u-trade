import { SearchIcon, XIcon } from '../../../shared/components/icons'

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  onFocusChange?: (focused: boolean) => void
  /** Fuera de la vista (oculto al bajar): sin foco por teclado. */
  hidden?: boolean
}

/** Buscador de 48 px: fondo blanco, borde fino, texto de 16 px (sin zoom en iOS) y botón para limpiar. */
export function SearchBar({ value, onChange, onFocusChange, hidden = false }: SearchBarProps) {
  return (
    <div
      className={`relative transition-opacity duration-200 ${hidden ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      <label>
        <span className="sr-only">Buscar ventas</span>
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-ink-500"
        />
        <input
          type="search"
          enterKeyHint="search"
          value={value}
          tabIndex={hidden ? -1 : undefined}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => onFocusChange?.(true)}
          onBlur={() => onFocusChange?.(false)}
          placeholder="Buscar comida, vendedor o lugar"
          className="h-12 w-full rounded-2xl border border-line bg-surface pr-12 pl-11 text-base text-ink-900 shadow-soft placeholder:text-ink-500 focus:border-brand-700 focus:ring-2 focus:ring-brand-700/30 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {value && !hidden && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Borrar búsqueda"
          className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-ink-500 hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <XIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
