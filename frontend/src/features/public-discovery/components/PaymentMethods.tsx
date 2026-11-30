import type { PublicPaymentMethod } from '../publicDiscovery.types'

const PAYMENT_LABELS: Record<PublicPaymentMethod, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  DEUNA: 'DeUna',
  PEIGO: 'Peigo',
}

export function PaymentMethods({ methods }: { methods: PublicPaymentMethod[] }) {
  if (methods.length === 0) {
    return <p className="text-sm text-ink-500">Sin métodos de pago indicados</p>
  }

  return (
    <div>
      <p className="text-xs font-semibold text-ink-500">Métodos de pago aceptados</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-900">
        {methods.map((method) => PAYMENT_LABELS[method]).join(' · ')}
      </p>
      <p className="mt-1 text-xs text-ink-500">Pago directo al retirar. U-Trade no procesa pagos.</p>
    </div>
  )
}
