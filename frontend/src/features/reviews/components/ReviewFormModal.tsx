import { useState, type FormEvent } from 'react'
import { Alert, Button, Modal, Textarea } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useCreateReview } from '../api/hooks'

interface ReviewFormModalProps {
  open: boolean
  onClose: () => void
  reservationId: string
  sellerName: string
  onSuccess: () => void
}

export function ReviewFormModal({
  open,
  onClose,
  reservationId,
  sellerName,
  onSuccess,
}: ReviewFormModalProps) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const mutation = useCreateReview(reservationId)

  function handleClose() {
    if (mutation.isPending) return
    onClose()
    setRating(0)
    setComment('')
    setSubmitted(false)
    mutation.reset()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedComment = comment.trim()
    mutation.mutate(
      trimmedComment ? { rating, comment: trimmedComment } : { rating },
      {
        onSuccess: () => {
          setSubmitted(true)
          onSuccess()
        },
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Califica tu experiencia"
      description={`Tu reseña ayuda a otras personas a conocer ${sellerName}.`}
    >
      {submitted ? (
        <div className="space-y-4">
          <Alert variant="success" title="Reseña publicada">
            Gracias por compartir tu experiencia.
          </Alert>
          <Button type="button" fullWidth onClick={handleClose}>Cerrar</Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <fieldset>
            <legend className="text-sm font-semibold text-ink-900">Calificación</legend>
            <div className="mt-2 flex gap-2" role="group" aria-label="Calificación de 1 a 5">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={rating === value}
                  aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
                  onClick={() => setRating(value)}
                  className={[
                    'min-h-11 min-w-11 rounded-xl border text-2xl transition-colors',
                    rating >= value
                      ? 'border-amber-300 bg-amber-50 text-amber-500'
                      : 'border-line bg-surface text-ink-300',
                  ].join(' ')}
                >
                  ★
                </button>
              ))}
            </div>
          </fieldset>

          <Textarea
            label="Comentario (opcional)"
            maxLength={500}
            rows={4}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            hint={`${comment.length}/500 caracteres`}
            placeholder="¿Cómo fue tu experiencia?"
          />

          {mutation.isError && (
            <Alert variant="error" title="No se pudo publicar la reseña">
              {getErrorMessage(mutation.error)}
            </Alert>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              fullWidth
              disabled={mutation.isPending}
              onClick={handleClose}
            >
              Cancelar
            </Button>
            <Button type="submit" fullWidth loading={mutation.isPending} disabled={rating === 0}>
              Publicar reseña
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
