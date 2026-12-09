import { useId, useRef, useState, type FormEvent } from 'react'
import type { ReportCategory, ReportTargetType } from '../api/reportsApi'
import { Alert, Button, Modal, Textarea } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useCreateReport } from '../api/hooks'

interface ReportModalProps {
  open: boolean
  onClose: () => void
  targetType: ReportTargetType
  targetId: string
  targetLabel: string
}

const REPORT_CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: 'FRAUD', label: 'Fraude o engaño' },
  { value: 'INAPPROPRIATE_CONTENT', label: 'Contenido inapropiado' },
  { value: 'PROHIBITED_ITEM', label: 'Producto prohibido' },
  { value: 'HARASSMENT', label: 'Acoso' },
  { value: 'SPAM', label: 'Spam' },
  { value: 'OTHER', label: 'Otro' },
]

export function ReportModal({
  open,
  onClose,
  targetType,
  targetId,
  targetLabel,
}: ReportModalProps) {
  const [category, setCategory] = useState<ReportCategory | ''>('')
  const [reason, setReason] = useState('')
  const [categoryError, setCategoryError] = useState<string | undefined>()
  const [reasonError, setReasonError] = useState<string | undefined>()

  const categoryId = useId()
  const categoryErrorId = `${categoryId}-error`
  const categoryHelpId = `${categoryId}-help`
  const categoryRef = useRef<HTMLSelectElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  const mutation = useCreateReport()

  function handleClose() {
    if (mutation.isPending) return
    onClose()
    setCategory('')
    setReason('')
    setCategoryError(undefined)
    setReasonError(undefined)
    mutation.reset()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedReason = reason.trim()
    const nextCategoryError = !category
      ? 'Selecciona el motivo del reporte antes de enviar.'
      : undefined
    const nextReasonError = !trimmedReason
      ? 'Describe brevemente el problema encontrado para que podamos revisarlo.'
      : undefined

    setCategoryError(nextCategoryError)
    setReasonError(nextReasonError)

    if (nextCategoryError) {
      categoryRef.current?.focus()
      return
    }
    if (nextReasonError) {
      reasonRef.current?.focus()
      return
    }

    if (!category) return

    mutation.mutate({
      target_type: targetType,
      target_id: targetId,
      category,
      reason: trimmedReason,
    })
  }

  const categoryDescribedBy = [categoryError ? categoryErrorId : null, categoryHelpId]
    .filter(Boolean)
    .join(' ')

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Reportar contenido"
      description={`Cuéntanos qué problema encontraste en ${targetLabel}.`}
    >
      {mutation.isSuccess ? (
        <div className="space-y-4">
          <Alert variant="success" title="Reporte recibido">
            Gracias por ayudarnos a mantener U-Trade seguro. Revisaremos el contenido reportado.
          </Alert>
          <Button type="button" fullWidth onClick={handleClose}>
            Cerrar
          </Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <p className="text-xs text-ink-700">
            Tu reporte es confidencial y solo lo verá el equipo de moderación. Todos los campos
            marcados con * son obligatorios.
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={categoryId} className="text-sm font-medium text-ink-900">
              Motivo del reporte{' '}
              <span aria-hidden="true" className="text-feedback-error">
                *
              </span>
            </label>
            <select
              ref={categoryRef}
              id={categoryId}
              name="category"
              required
              value={category}
              aria-invalid={categoryError ? true : undefined}
              aria-describedby={categoryDescribedBy}
              onChange={(event) => {
                const selected = REPORT_CATEGORIES.find(
                  (item) => item.value === event.target.value,
                )
                setCategory(selected?.value ?? '')
                if (categoryError) setCategoryError(undefined)
              }}
              className={[
                'min-h-11 w-full rounded-xl border bg-surface px-3.5 text-base text-ink-900 transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2',
                categoryError
                  ? 'border-feedback-error focus:border-feedback-error focus-visible:outline-feedback-error'
                  : 'border-ink-500 focus:border-brand-700 focus-visible:outline-brand-700',
              ].join(' ')}
            >
              <option value="" disabled>
                Selecciona una categoría
              </option>
              {REPORT_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {categoryError && (
              <p id={categoryErrorId} className="text-xs font-medium text-feedback-error">
                {categoryError}
              </p>
            )}
            <p id={categoryHelpId} className="text-xs text-ink-500">
              Elige la opción que mejor describa el problema.
            </p>
          </div>

          <Textarea
            ref={reasonRef}
            label="Descripción"
            name="reason"
            required
            maxLength={500}
            rows={4}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              if (reasonError) setReasonError(undefined)
            }}
            error={reasonError}
            hint={`${reason.length}/500 caracteres`}
            placeholder="Describe brevemente el motivo del reporte."
          />

          {mutation.isError && (
            <Alert variant="error" title="No se pudo enviar el reporte">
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
              Enviar reporte
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
