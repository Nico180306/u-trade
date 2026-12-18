import type { CSSProperties, ReactNode } from 'react'
import { AnimatedList } from '../../../../shared/components/AnimatedList'
import { PackagePlusIcon, PlusIcon } from '../../../../shared/components/icons'

export interface ProductsSectionProps {
  count: number
  editable: boolean
  /** Texto de ayuda bajo el título. */
  hint: string
  onAdd: () => void
  /** Las filas de producto (ProductRow). */
  children: ReactNode
  className?: string
  style?: CSSProperties
}

/** Productos de la venta: estado vacío con un solo botón, o la lista con "Agregar" en la cabecera. */
export function ProductsSection({ count, editable, hint, onAdd, children, className = '', style }: ProductsSectionProps) {
  const empty = count === 0

  return (
    <section aria-labelledby="products-title" style={style} className={`rounded-3xl bg-surface p-5 shadow-soft ${className}`}>
      <div className="flex items-center gap-2">
        <h2 id="products-title" className="text-[17px] font-semibold text-ink-900">
          Productos
        </h2>
        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700 tabular-nums">
          {count}
          <span className="sr-only"> {count === 1 ? 'producto' : 'productos'}</span>
        </span>
        {editable && !empty && (
          <button
            type="button"
            onClick={onAdd}
            className="ml-auto inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-brand-50 pr-4 pl-3 text-sm font-semibold text-brand-700 transition duration-150 hover:bg-brand-100 active:scale-95"
          >
            <PlusIcon aria-hidden="true" className="h-4 w-4" />
            Agregar
          </button>
        )}
      </div>
      <p className="mt-1 text-[13px] text-ink-500">{hint}</p>

      {empty ? (
        <div className="mt-4 flex flex-col items-center rounded-2xl bg-brand-50/50 px-5 py-6 text-center">
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <PackagePlusIcon aria-hidden="true" className="h-10 w-10" strokeWidth={1.75} />
          </span>
          <h3 className="mt-3 text-base font-semibold text-ink-900">Aún no hay productos</h3>
          <p className="mt-1 max-w-xs text-sm text-ink-500">Añade nombre, precio y stock. La foto es opcional.</p>
          {editable && (
            <button
              type="button"
              onClick={onAdd}
              className="mt-4 inline-flex h-12 cursor-pointer items-center gap-2 rounded-2xl bg-brand-solid px-5 text-base font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98]"
            >
              <PlusIcon aria-hidden="true" className="h-5 w-5" />
              Agregar producto
            </button>
          )}
        </div>
      ) : (
        <AnimatedList as="div" className="mt-4 space-y-2.5">
          {children}
        </AnimatedList>
      )}
    </section>
  )
}
