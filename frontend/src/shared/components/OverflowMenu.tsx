import { useEffect, useId, useRef, useState, type ComponentType, type SVGProps } from 'react'
import { Link } from 'react-router-dom'
import { MoreVerticalIcon } from './icons'

export interface OverflowMenuItem {
  key: string
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  /** Acción del ítem; si hay `to`, el ítem es un enlace. */
  onSelect?: () => void
  to?: string
  /** danger: texto rojo (ej. "Cancelar venta", "Eliminar"). */
  tone?: 'default' | 'danger'
  disabled?: boolean
}

export interface OverflowMenuProps {
  /** Nombre accesible del botón, ej. "Más acciones de Brownies". */
  label: string
  items: OverflowMenuItem[]
  /** sm: botón de 40 px (filas de producto); md: 44 px. */
  size?: 'sm' | 'md'
}

const ITEM =
  'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium hover:bg-canvas focus-visible:bg-canvas disabled:cursor-not-allowed disabled:text-ink-500'

/** Menú de tres puntos con acciones secundarias. Se cierra al tocar fuera o con Escape. */
export function OverflowMenu({ label, items, size = 'md' }: OverflowMenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  if (items.length === 0) return null

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={[
          'flex cursor-pointer items-center justify-center rounded-full text-ink-700 transition duration-150 hover:bg-canvas active:scale-95',
          size === 'sm' ? 'h-10 w-10' : '-mr-2 h-11 w-11',
        ].join(' ')}
      >
        <MoreVerticalIcon aria-hidden="true" className="h-5 w-5" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="card-enter absolute top-11 right-0 z-20 w-52 rounded-2xl bg-surface p-1.5 shadow-[0_8px_32px_rgba(15,92,69,0.18)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.55)] dark:ring-1 dark:ring-line"
        >
          {items.map((item) => {
            const Icon = item.icon
            const toneClass = item.tone === 'danger' ? 'text-feedback-error' : 'text-ink-900'
            const iconClass = item.tone === 'danger' ? 'text-feedback-error' : 'text-ink-700'
            const content = (
              <>
                <Icon aria-hidden="true" className={`h-4 w-4 ${iconClass}`} />
                {item.label}
              </>
            )
            return item.to ? (
              <Link key={item.key} role="menuitem" to={item.to} onClick={() => setOpen(false)} className={`${ITEM} ${toneClass}`}>
                {content}
              </Link>
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false)
                  item.onSelect?.()
                }}
                className={`${ITEM} ${toneClass}`}
              >
                {content}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
