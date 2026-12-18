/**
 * Único punto de entrada a `sonner`: las pantallas llaman a `notify.*`, no a la librería.
 * El <Toaster> vive una sola vez en el layout (AppToaster). Sin datos personales en los mensajes.
 */
import { toast } from 'sonner'

const SUCCESS_MS = 2600
const INFO_MS = 6000
const ERROR_MS = 6000
const UNDO_MS = 6000

export const notify = {
  /** Confirmación breve (ej. "Cambios guardados"). */
  success(message: string) {
    return toast.success(message, { duration: SUCCESS_MS })
  },

  /** Aviso informativo con acción rápida opcional (ej. nueva reserva para vendedor). */
  info(message: string, options: { actionLabel?: string; onAction?: () => void } = {}) {
    const { actionLabel, onAction } = options
    return toast(message, {
      duration: INFO_MS,
      action:
        actionLabel && onAction
          ? { label: actionLabel, onClick: () => onAction() }
          : undefined,
    })
  },

  /** Error; con `retry` muestra el botón "Reintentar". */
  error(message: string, options: { retry?: () => void } = {}) {
    const { retry } = options
    return toast.error(message, {
      duration: ERROR_MS,
      action: retry ? { label: 'Reintentar', onClick: () => retry() } : undefined,
    })
  },

  /** Acción reversible con botón "Deshacer". */
  undo(message: string, onUndo: () => void) {
    return toast(message, {
      duration: UNDO_MS,
      action: { label: 'Deshacer', onClick: () => onUndo() },
    })
  },

  /** Cierra el aviso indicado o todos. */
  dismiss(id?: string | number) {
    toast.dismiss(id)
  },
}
