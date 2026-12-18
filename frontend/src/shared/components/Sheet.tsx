import { useRef, type ReactNode } from 'react'
import { Drawer } from 'vaul'
import { XIcon } from './icons'

export interface SheetProps {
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

/**
 * Hoja inferior sobre vaul (Radix Dialog): role="dialog", aria-modal, focus trap, Escape y
 * devolución del foco al cerrar los da Radix. Se arrastra solo desde la cabecera
 * (cuerpo y footer llevan data-vaul-no-drag) y vaul recoloca la hoja cuando aparece el teclado.
 * prefers-reduced-motion: ver [data-vaul-drawer] en index.css.
 */
export function Sheet({ open, onClose, title, description, footer, dismissible = true, children }: SheetProps) {
  const contentRef = useRef<HTMLDivElement>(null)

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
      dismissible={dismissible}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-scrim/45 backdrop-blur-sm dark:bg-scrim/70" />
        <Drawer.Content
          ref={contentRef}
          tabIndex={-1}
          // Foco en la hoja (no en el primer campo): no abre el teclado ni enfoca la X al abrir.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            contentRef.current?.focus({ preventScroll: true })
          }}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-3xl bg-surface shadow-2xl outline-none dark:ring-1 dark:ring-line"
        >
          <div className="shrink-0 px-5 pt-2.5 pb-4 select-none">
            <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line" />
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Drawer.Title className="font-display text-[22px] leading-tight font-bold tracking-tight text-balance text-ink-900">
                  {title}
                </Drawer.Title>
                {description && (
                  <Drawer.Description className="mt-1 text-sm text-ink-500">{description}</Drawer.Description>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={!dismissible}
                aria-label="Cerrar"
                className="group -mt-1 -mr-1.5 flex h-11 w-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full outline-none disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink-700 transition duration-150 group-hover:bg-line group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-brand-700 group-active:scale-95">
                  <XIcon className="h-[18px] w-[18px]" />
                </span>
              </button>
            </div>
          </div>

          <div data-vaul-no-drag className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
            {children}
          </div>

          {footer && (
            <div
              data-vaul-no-drag
              className="shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-10px_20px_-16px_rgba(15,92,69,0.35)] dark:border-t dark:border-line/60 dark:shadow-[0_-10px_20px_-16px_rgba(0,0,0,0.7)]"
            >
              {footer}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
