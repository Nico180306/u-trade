import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from './icons'

export interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  /** Zona fija al fondo (botones). Queda visible aunque el contenido haga scroll. */
  footer?: ReactNode
  /** En false no se puede cerrar (X, overlay, Escape ni arrastre), por ejemplo mientras se envía. */
  dismissible?: boolean
  children: ReactNode
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
/** Distancia de arrastre hacia abajo que cierra la hoja. */
const DRAG_CLOSE_PX = 96

export function BottomSheet({
  open,
  onClose,
  title,
  description,
  footer,
  dismissible = true,
  children,
}: BottomSheetProps) {
  const titleId = useId()
  const descriptionId = useId()
  const sheetRef = useRef<HTMLDivElement>(null)
  const dragStartY = useRef<number | null>(null)
  const [dragOffset, setDragOffset] = useState(0)

  // Bloqueo del scroll del body y foco inicial / devolución del foco al cerrar.
  useEffect(() => {
    if (!open) return

    const previouslyFocused = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheetRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus?.()
    }
  }, [open])

  // Escape cierra y Tab queda atrapado dentro de la hoja.
  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && dismissible) {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !sheetRef.current) return

      const focusable = Array.from(sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      if (focusable.length === 0) {
        event.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === sheetRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, dismissible, onClose])

  if (!open) {
    return null
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!dismissible || (event.target as HTMLElement).closest('button')) return
    dragStartY.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (dragStartY.current === null) return
    setDragOffset(Math.max(0, event.clientY - dragStartY.current))
  }

  function handlePointerEnd() {
    if (dragStartY.current === null) return
    dragStartY.current = null
    if (dragOffset > DRAG_CLOSE_PX) {
      onClose()
    }
    setDragOffset(0)
  }

  // Portal al body: un contenedor con animación o transform no puede encerrar la hoja (position: fixed).
  // m-0: si la hoja queda dentro de un contenedor con space-y, el margen no la separa del borde inferior.
  return createPortal(
    <div
      className="sheet-backdrop-in fixed inset-0 z-50 m-0 flex items-end justify-center bg-scrim/45 backdrop-blur-sm sm:items-center sm:p-4 dark:bg-scrim/70"
      onClick={dismissible ? onClose : undefined}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        style={dragOffset > 0 ? { transform: `translateY(${dragOffset}px)`, transition: 'none' } : undefined}
        className="sheet-slide-up flex max-h-[90vh] w-full max-w-md flex-col rounded-t-3xl bg-surface shadow-2xl transition-transform duration-200 outline-none sm:rounded-3xl dark:ring-1 dark:ring-line"
      >
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="shrink-0 touch-none px-5 pt-2.5 pb-4 select-none"
        >
          <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line" />
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display text-[22px] leading-tight font-bold tracking-tight text-ink-900"
              >
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-1 text-sm text-ink-500">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={!dismissible}
              aria-label="Cerrar"
              className="group -mt-1 -mr-1.5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink-700 transition duration-150 group-hover:bg-line group-active:scale-95">
                <XIcon className="h-[18px] w-[18px]" />
              </span>
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>

        {footer && (
          <div className="shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-10px_20px_-16px_rgba(15,92,69,0.35)] dark:border-t dark:border-line/60 dark:shadow-[0_-10px_20px_-16px_rgba(0,0,0,0.7)]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
