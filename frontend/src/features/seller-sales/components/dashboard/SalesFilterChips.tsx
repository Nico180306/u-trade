import { FilterChips } from '../../../public-discovery/components/FilterChips'

export type SalesFilterKey = 'ALL' | 'LIVE' | 'DRAFT' | 'ARCHIVED'

// Mismos valores de filtro que antes; solo cambian las etiquetas.
const LABELS: Record<SalesFilterKey, string> = {
  ALL: 'Todas',
  LIVE: 'Activas',
  DRAFT: 'Borradores',
  ARCHIVED: 'Cerradas',
}
const ORDER: SalesFilterKey[] = ['ALL', 'LIVE', 'DRAFT', 'ARCHIVED']

export interface SalesFilterChipsProps {
  value: SalesFilterKey
  counts: Record<SalesFilterKey, number>
  onChange: (value: SalesFilterKey) => void
}

/** Una sola fila deslizable; los filtros vacíos se ocultan (salvo "Todas" y el que esté elegido). */
export function SalesFilterChips({ value, counts, onChange }: SalesFilterChipsProps) {
  return (
    <FilterChips
      label="Filtrar mis ventas"
      options={ORDER.filter((key) => key === 'ALL' || key === value || counts[key] > 0).map((key) => ({
        key,
        label: LABELS[key],
        count: counts[key],
        selected: value === key,
        onToggle: () => onChange(key),
      }))}
    />
  )
}
