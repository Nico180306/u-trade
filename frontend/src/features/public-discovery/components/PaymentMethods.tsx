import { WalletIcon } from '../../../shared/components/icons'
import type { PublicPaymentMethod } from '../api'
import { PAYMENT_LABELS } from '../paymentLabels'

const DEFAULT_NOTE = 'Pago directo al retirar. U-Trade no procesa pagos.'

export interface PaymentMethodsProps {
  methods: PublicPaymentMethod[]
  /** Texto gris debajo de las píldoras. */
  note?: string
}

export function PaymentMethods({ methods, note = DEFAULT_NOTE }: PaymentMethodsProps) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <WalletIcon aria-label="Métodos de pago aceptados" role="img" className="h-4 w-4 shrink-0 text-ink-500" />
        {methods.length > 0 ? (
          <ul className="-mr-4 flex gap-1.5 overflow-x-auto pr-4 [scrollbar-width:none]">
            {methods.map((method) => (
              <li
                key={method}
                className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-ink-700 ring-1 ring-line"
              >
                {PAYMENT_LABELS[method]}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-ink-700">Métodos de pago no especificados</p>
        )}
      </div>
      <p className="mt-1.5 text-xs text-ink-500">{note}</p>
    </div>
  )
}
