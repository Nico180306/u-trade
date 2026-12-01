import { useState, type FormEvent } from 'react'
import { Alert, Button, Modal, Textarea } from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import { useCreateNoShowDispute } from '../api'

const MIN_REASON_LENGTH = 20
const MAX_REASON_LENGTH = 1000

interface NoShowDisputeModalProps {
  open: boolean
  onClose: () => void
  reservationId: string
  saleTitle: string
}

export function NoShowDisputeModal({
  open,
  onClose,
  reservationId,
  saleTitle,
}: NoShowDisputeModalProps) {
  const [reason, setReason] = useState('')
  const [validationError, setValidationError] = useState<string | undefined>()
  const disputeMutation = useCreateNoShowDispute(reservationId)
  const fieldErrors = getFieldErrors(disputeMutation.error)

  function handleClose() {
    if (disputeMutation.isPending) {
      return
    }
    setReason('')
    setValidationError(undefined)
    disputeMutation.reset()
    onClose()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedReason = reason.trim()

    if (trimmedReason.length === 0) {
      setValidationError('Escribe el motivo de la disputa.')
      return
    }
    if (trimmedReason.length < MIN_REASON_LENGTH) {
      setValidationError(
        `Describe brevemente lo ocurrido (mínimo ${MIN_REASON_LENGTH} caracteres).`,
      )
      return
    }

    setValidationError(undefined)
    disputeMutation.mutate(trimmedReason, {
      onSuccess: () => {
        setReason('')
        onClose()
      },
    })
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Disputar No-Show"
      description="Si crees que hubo un error, explica brevemente qué ocurrió. Puedes presentar la disputa dentro de las 72 horas posteriores al strike."
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="rounded-xl border border-line bg-canvas p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Venta</p>
          <p className="mt-1 break-words text-sm font-semibold text-ink-900">{saleTitle}</p>
        </div>

        {disputeMutation.isError && (
          <Alert variant="error">{getErrorMessage(disputeMutation.error)}</Alert>
        )}

        <Textarea
          label="Motivo de la disputa"
          name="reason"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value)
            setValidationError(undefined)
            if (disputeMutation.isError) {
              disputeMutation.reset()
            }
          }}
          placeholder="Cuéntanos qué ocurrió para que podamos revisar el caso."
          maxLength={MAX_REASON_LENGTH}
          required
          error={validationError ?? fieldErrors.reason}
          hint="Incluye los detalles necesarios, sin compartir información sensible."
        />
        <p className="-mt-2 text-right text-xs tabular-nums text-ink-500" aria-live="polite">
          {reason.length}/{MAX_REASON_LENGTH}
        </p>

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={disputeMutation.isPending}
          >
            Enviar disputa
          </Button>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            size="lg"
            disabled={disputeMutation.isPending}
            onClick={handleClose}
          >
            Volver
          </Button>
        </div>
      </form>
    </Modal>
  )
}
