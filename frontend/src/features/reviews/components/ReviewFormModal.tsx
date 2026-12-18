import { useId, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Modal, Textarea } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useCreateReview } from '../api/hooks'

interface ReviewFormModalProps {
  open: boolean
  onClose: () => void
  reservationId: string
  sellerName: string
  initialRating?: number
  onSuccess: () => void
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      className="h-6 w-6"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2.75l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.64l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.75z" />
    </svg>
  )
}

export function ReviewFormModal({
  open,
  onClose,
  reservationId,
  sellerName,
  initialRating = 0,
  onSuccess,
}: ReviewFormModalProps) {
  const [rating, setRating] = useState(initialRating)
  const [comment, setComment] = useState('')
  const [ratingError, setRatingError] = useState<string | undefined>()
  const [submitted, setSubmitted] = useState(false)

  const ratingBaseId = useId()
  const ratingHelpId = `${ratingBaseId}-help`
  const ratingErrorId = `${ratingBaseId}-error`
  const firstStarRef = useRef<HTMLButtonElement>(null)

  const mutation = useCreateReview(reservationId)

  function handleClose() {
    if (mutation.isPending) return
    onClose()
    setRating(0)
    setComment('')
    setRatingError(undefined)
    setSubmitted(false)
    mutation.reset()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (rating < 1 || rating > 5) {
      setRatingError('Selecciona una calificación de 1 a 5 estrellas antes de publicar.')
      firstStarRef.current?.focus()
      return
    }

    setRatingError(undefined)
    mutation.mutate(
      { rating, comment: comment.trim() },
      {
        onSuccess: () => {
          setSubmitted(true)
          onSuccess()
        },
      },
    )
  }

  const ratingDescribedBy = [ratingError ? ratingErrorId : null, ratingHelpId]
    .filter(Boolean)
    .join(' ')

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
          <Button type="button" fullWidth onClick={handleClose}>
            Cerrar
          </Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <fieldset aria-describedby={ratingDescribedBy}>
            <legend className="text-sm font-semibold text-ink-900">
              Calificación{' '}
              <span aria-hidden="true" className="text-feedback-error">
                *
              </span>
            </legend>
            <p id={ratingHelpId} className="mt-1 text-xs text-ink-700">
              {rating > 0
                ? `Seleccionaste ${rating} de 5 ${rating === 1 ? 'estrella' : 'estrellas'}.`
                : 'Elige entre 1 y 5 estrellas (obligatorio).'}
            </p>
            <div className="mt-2 flex gap-2" role="group" aria-label="Calificación de 1 a 5">
              {[1, 2, 3, 4, 5].map((value) => {
                const isSelected = rating >= value
                return (
                  <button
                    key={value}
                    ref={value === 1 ? firstStarRef : undefined}
                    type="button"
                    aria-pressed={rating === value}
                    aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
                    aria-describedby={ratingDescribedBy}
                    onClick={() => {
                      setRating(value)
                      if (ratingError) setRatingError(undefined)
                    }}
                    className={[
                      'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
                      isSelected
                        ? 'border-accent-800 bg-accent-100 text-accent-800 hover:bg-amber-200 dark:hover:bg-accent-100/80'
                        : 'border-ink-500 bg-surface text-ink-500 hover:border-accent-800 hover:bg-accent-100/70 hover:text-accent-800',
                    ].join(' ')}
                  >
                    <StarIcon filled={isSelected} />
                  </button>
                )
              })}
            </div>
            {ratingError && (
              <p id={ratingErrorId} className="mt-2 text-xs font-medium text-feedback-error">
                {ratingError}
              </p>
            )}
          </fieldset>

          <Textarea
            label="Comentario (opcional)"
            name="comment"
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
            <Button type="submit" fullWidth loading={mutation.isPending}>
              Publicar reseña
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
