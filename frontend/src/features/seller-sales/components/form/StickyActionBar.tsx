import type { ReactNode } from 'react'
import { useKeyboardOpen } from '../../../../shared/hooks/useKeyboardOpen'

/**
 * Barra fija con la acción principal. Va 8 px por encima de la barra inferior; con el teclado abierto
 * (la barra inferior se esconde) baja al borde para seguir visible.
 */
export function StickyActionBar({ children }: { children: ReactNode }) {
  const keyboardOpen = useKeyboardOpen()
  return (
    <div
      className={[
        'fixed inset-x-0 z-30 px-4 transition-[bottom] duration-200 sm:bottom-4',
        keyboardOpen ? 'bottom-0 pb-2' : 'bottom-[calc(4rem+env(safe-area-inset-bottom)+0.5rem)]',
      ].join(' ')}
    >
      <div className="mx-auto max-w-2xl rounded-3xl bg-surface/90 p-3 shadow-[0_-4px_24px_rgba(15,92,69,0.12)] backdrop-blur-md">
        {children}
      </div>
    </div>
  )
}
