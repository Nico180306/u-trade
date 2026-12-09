import type { PublicPaymentMethod } from '../api'
import { PAYMENT_LABELS } from '../paymentLabels'

export function PaymentMethods({ methods }: { methods: PublicPaymentMethod[] }) {
  return (
    <div>
      <p className="text-xs font-semibold text-ink-500">Métodos de pago aceptados</p>
      {methods.length > 0 ? (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {methods.map((method) => (
            <li
              key={method}
              className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-ink-900"
            >
              {PAYMENT_LABELS[method]}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-ink-900">No especificados</p>
      )}
      <p className="mt-1.5 text-xs text-ink-500">Pago directo al retirar. U-Trade no procesa pagos.</p>
    </div>
  )
}
