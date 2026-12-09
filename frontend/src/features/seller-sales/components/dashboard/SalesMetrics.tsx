import type { ComponentType, SVGProps } from 'react'
import { PackageIcon, RadioIcon, ShoppingBagIcon } from '../../../../shared/components/icons'

export interface SalesMetricsProps {
  activeSales: number
  availableUnits: number
  reservedUnits: number
}

function Metric({ icon: Icon, value, label }: { icon: ComponentType<SVGProps<SVGSVGElement>>; value: number; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface p-3 text-center shadow-soft">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <Icon aria-hidden="true" className="h-4 w-4" />
      </span>
      <span className="text-xl leading-tight font-bold text-ink-900 tabular-nums">{value}</span>
      <span className="text-xs leading-tight text-ink-500">{label}</span>
    </div>
  )
}

/** Tres números de las ventas activas (en curso, próximas y en conciliación). Todo sale de los datos ya cargados. */
export function SalesMetrics({ activeSales, availableUnits, reservedUnits }: SalesMetricsProps) {
  return (
    <div className="grid grid-cols-3 gap-2" aria-label="Resumen de tus ventas activas">
      <Metric icon={RadioIcon} value={activeSales} label={activeSales === 1 ? 'venta activa' : 'ventas activas'} />
      <Metric icon={PackageIcon} value={availableUnits} label={availableUnits === 1 ? 'unidad disponible' : 'unidades disponibles'} />
      <Metric icon={ShoppingBagIcon} value={reservedUnits} label={reservedUnits === 1 ? 'unidad reservada' : 'unidades reservadas'} />
    </div>
  )
}
