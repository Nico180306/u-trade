import { Link } from 'react-router-dom'
import { CopyIcon, PackageIcon } from '../../../../shared/components/icons'
import type { Sale } from '../../api'
import { describeSaleDate, getSaleUnits } from './sellerSaleDisplay'

export interface ClosedSaleRowProps {
  sale: Sale
  onDuplicate: () => void
  duplicating: boolean
  duplicateDisabled: boolean
}

/** Venta borrador, cerrada o cancelada: fila compacta tocable + botón de duplicar al lado (no dentro del enlace). */
export function ClosedSaleRow({ sale, onDuplicate, duplicating, duplicateDisabled }: ClosedSaleRowProps) {
  const isDraft = sale.status === 'DRAFT'
  const isCancelled = sale.status === 'CANCELLED'
  const firstImage = [...sale.items].sort((a, b) => a.display_order - b.display_order).find((item) => item.image_url)?.image_url
  const { reserved } = getSaleUnits(sale)

  const chip = isDraft
    ? { label: 'Borrador', className: 'bg-accent-100 text-accent-800' }
    : isCancelled
      ? { label: 'Cancelada', className: 'bg-feedback-error-bg text-feedback-error' }
      : { label: 'Cerrada', className: 'bg-canvas text-ink-700 ring-1 ring-line' }

  return (
    <div className={`flex items-center gap-1 rounded-2xl bg-surface pr-1 shadow-soft ${isDraft ? '' : 'opacity-90'}`}>
      <Link
        to={`/seller/sales/${sale.id}`}
        className="flex min-h-20 min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 transition duration-150 active:scale-[0.98]"
      >
        {firstImage ? (
          <img
            src={firstImage}
            alt=""
            loading="lazy"
            className={`h-14 w-14 shrink-0 rounded-xl bg-brand-50 object-cover ${isCancelled ? 'grayscale' : ''}`}
          />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <PackageIcon className="h-6 w-6" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold text-ink-900">{sale.title}</span>
          <span className="block truncate text-[13px] text-ink-500">{describeSaleDate(sale)}</span>
          <span className="mt-1 flex items-center gap-2">
            <span className={`inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold ${chip.className}`}>{chip.label}</span>
            {isDraft ? (
              <span className="text-xs font-semibold text-brand-700">Continuar y publicar</span>
            ) : (
              reserved > 0 && (
                <span className="text-xs text-ink-700 tabular-nums">
                  {reserved} {reserved === 1 ? 'reservada' : 'reservadas'}
                </span>
              )
            )}
          </span>
        </span>
      </Link>
      <button
        type="button"
        onClick={onDuplicate}
        disabled={duplicateDisabled}
        aria-label={duplicating ? `Duplicando ${sale.title}` : `Duplicar ${sale.title}`}
        aria-busy={duplicating || undefined}
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-700 transition duration-150 hover:bg-canvas active:scale-95 disabled:cursor-not-allowed disabled:text-ink-500"
      >
        {duplicating ? (
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <CopyIcon aria-hidden="true" className="h-5 w-5" />
        )}
      </button>
    </div>
  )
}
