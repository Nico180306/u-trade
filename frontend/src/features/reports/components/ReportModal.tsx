import { useState, type FormEvent } from 'react'
import type { ReportTargetType } from '../api/reportsApi'
import { Alert, Button, Modal, Textarea } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useCreateReport } from '../api/hooks'
import type { ReportCategory } from '../api/reportsApi'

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
  const mutation = useCreateReport()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!category) return

    mutation.mutate(
      {
        target_type: targetType,
        target_id: targetId,
        category,
        reason: reason.trim(),
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose()
      }}
      title="Reportar contenido"
      description={`Cuéntanos qué problema encontraste en ${targetLabel}.`}
    >
      {mutation.isSuccess ? (
        <div className="space-y-4">
          <Alert variant="success" title="Reporte recibido">
            Gracias por ayudarnos a mantener U-Trade seguro. Revisaremos el contenido reportado.
          </Alert>
          <Button type="button" fullWidth onClick={onClose}>Cerrar</Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <p className="text-xs text-ink-500">
            Tu reporte es confidencial y solo lo verá el equipo de moderación.
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="report-category" className="text-sm font-medium text-ink-900">
              Motivo del reporte <span className="text-feedback-error">*</span>
            </label>
            <select
              id="report-category"
              required
              value={category}
              onChange={(event) => {
                const selected = REPORT_CATEGORIES.find(
                  (item) => item.value === event.target.value,
                )
                setCategory(selected?.value ?? '')
              }}
              className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-base text-ink-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="" disabled>Selecciona una categoría</option>
              {REPORT_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </div>

          <Textarea
            label="Descripción"
            required
            maxLength={500}
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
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
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              fullWidth
              loading={mutation.isPending}
              disabled={!category || !reason.trim()}
            >
              Enviar reporte
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
