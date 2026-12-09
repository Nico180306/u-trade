import type { ComponentType, CSSProperties, ReactNode, SVGProps } from 'react'
import { ClockIcon, MapPinIcon, PencilIcon, TagIcon, WalletIcon } from '../../../../shared/components/icons'
import { formatEcuadorFriendlyDayTime } from '../../../../shared/utils/format'
import type { Sale } from '../../api'
import { formatPaymentMethods } from '../../constants'

export interface SaleSummaryCardProps {
  sale: Pick<Sale, 'title' | 'location_text' | 'starts_at' | 'ends_at' | 'accepted_payment_methods'>
  nowMs: number
  /** Sin onEdit (venta cerrada o cancelada) no aparece "Editar". */
  onEdit?: () => void
  className?: string
  style?: CSSProperties
}

/** "Hoy 01:00 → Mañana 17:00" en hora de Ecuador. */
function describeScheduleRange(startsAt: string, endsAt: string, nowMs: number): string {
  const start = formatEcuadorFriendlyDayTime(startsAt, nowMs)
  const end = formatEcuadorFriendlyDayTime(endsAt, nowMs)
  if (!start || !end) return ''
  const endLabel = end.day === start.day ? end.time : `${end.day} ${end.time}`
  return `${start.day} ${start.time} → ${endLabel}`
}

function SummaryRow({ icon: Icon, label, children }: { icon: ComponentType<SVGProps<SVGSVGElement>>; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <Icon aria-hidden="true" className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="sr-only">{label}</dt>
        <dd className="pt-1 text-[15px] break-words text-ink-900">{children}</dd>
      </div>
    </div>
  )
}

/** Resumen de los datos de la venta; "Editar" abre el formulario completo en una hoja. */
export function SaleSummaryCard({ sale, nowMs, onEdit, className = '', style }: SaleSummaryCardProps) {
  return (
    <section aria-labelledby="sale-summary-title" style={style} className={`rounded-3xl bg-surface p-5 shadow-soft ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="sale-summary-title" className="text-[17px] font-semibold text-ink-900">
          Datos de la venta
        </h2>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="-mr-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-95"
          >
            <PencilIcon aria-hidden="true" className="h-4 w-4" />
            Editar
          </button>
        )}
      </div>

      <dl className="mt-4 space-y-3">
        <SummaryRow icon={TagIcon} label="Título">
          {sale.title}
        </SummaryRow>
        <SummaryRow icon={MapPinIcon} label="Punto de retiro">
          {sale.location_text}
        </SummaryRow>
        <SummaryRow icon={ClockIcon} label="Horario (hora de Ecuador)">
          <span className="tabular-nums">{describeScheduleRange(sale.starts_at, sale.ends_at, nowMs)}</span>
        </SummaryRow>
        <SummaryRow icon={WalletIcon} label="Métodos de pago">
          {formatPaymentMethods(sale.accepted_payment_methods)}
        </SummaryRow>
      </dl>
    </section>
  )
}
