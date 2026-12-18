import { Link } from 'react-router-dom'
import { FixedPortal } from '../../../../shared/components/FixedLayer'
import { PlusIcon } from '../../../../shared/components/icons'
import { useHideOnScroll } from '../../../../shared/hooks/useHideOnScroll'

/** "Nueva venta" flotante sobre la barra inferior: se encoge a solo ícono al bajar y se expande al subir. */
export function NewSaleFab() {
  const compact = useHideOnScroll(160)
  return (
    <FixedPortal>
    <Link
      to="/seller/sales/new"
      aria-label="Nueva venta"
      className={[
        'fixed right-4 bottom-[calc(4rem+env(safe-area-inset-bottom)+1rem)] z-30 flex h-[52px] items-center justify-center gap-2 rounded-full bg-brand-solid text-[15px] font-semibold text-white sm:bottom-6',
        'shadow-[0_8px_20px_rgba(15,92,69,0.35)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.55)] transition-[width,padding,background-color] duration-200 ease-out hover:bg-brand-solid-hover active:scale-95',
        compact ? 'w-[52px] px-0' : 'w-auto px-5',
      ].join(' ')}
    >
      <PlusIcon aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={2.5} />
      <span className={compact ? 'sr-only' : ''}>Nueva venta</span>
    </Link>
    </FixedPortal>
  )
}
