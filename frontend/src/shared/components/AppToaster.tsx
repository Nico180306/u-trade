import { Toaster } from 'sonner'
import { AlertCircleIcon, CheckCircleIcon } from './icons'

/**
 * Contenedor único de avisos (sonner), con el look de marca del aviso anterior:
 * éxito = píldora ink-900 + texto blanco (≈15:1) y check menta decorativo;
 * error = rojo suave, texto feedback-error (≈6:1). sonner ya anuncia con aria-live="polite"
 * y quita sus animaciones con prefers-reduced-motion.
 */
export function AppToaster() {
  // Encima de la barra inferior (64 px + safe area + 16 px), como el aviso anterior.
  const bottomOffset = 'calc(5rem + env(safe-area-inset-bottom))'

  return (
    <Toaster
      position="bottom-center"
      visibleToasts={3}
      offset={{ bottom: 24 }}
      mobileOffset={{ bottom: bottomOffset, left: 16, right: 16 }}
      containerAriaLabel="Notificaciones"
      icons={{
        success: <CheckCircleIcon aria-hidden="true" className="h-4 w-4 text-brand-mint" />,
        error: <AlertCircleIcon aria-hidden="true" className="h-4 w-4" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'group mx-auto flex w-fit max-w-full items-center gap-2 rounded-full bg-ink-900 py-2.5 pr-4 pl-4 font-sans text-sm font-semibold text-white shadow-soft has-[button]:pr-1.5',
          error: '!bg-feedback-error-bg !text-feedback-error ring-1 ring-feedback-error/30',
          icon: 'flex shrink-0 items-center',
          title: 'leading-snug',
          actionButton:
            'ml-1 min-h-9 shrink-0 cursor-pointer rounded-full bg-white/15 px-3 text-sm font-bold text-white hover:bg-white/25 group-data-[type=error]:bg-surface group-data-[type=error]:text-feedback-error',
        },
      }}
    />
  )
}
