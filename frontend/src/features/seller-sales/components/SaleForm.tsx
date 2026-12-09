import { useState, type FormEvent } from 'react'
import { Alert, Button, Input, Textarea } from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import {
  ecuadorInputsToUtcIso,
  utcIsoToEcuadorDateTimeInputs,
} from '../../../shared/utils/format'
import type { PaymentMethod, Sale, SaleCreateRequest } from '../api'
import { PAYMENT_METHOD_OPTIONS } from '../constants'

export interface SaleFormProps {
  initialSale?: Sale
  submitLabel: string
  isSubmitting: boolean
  submitError: unknown
  disabled?: boolean
  onSubmit: (payload: SaleCreateRequest) => void
}

function buildDefaultScheduleInputs(): {
  startDate: string
  startTime: string
  endDate: string
  endTime: string
} {
  const now = new Date()
  const start = new Date(now.getTime() + 60 * 60 * 1000)
  start.setUTCMinutes(0, 0, 0)
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)

  const startParts = utcIsoToEcuadorDateTimeInputs(start.toISOString())
  const endParts = utcIsoToEcuadorDateTimeInputs(end.toISOString())
  return {
    startDate: startParts.date,
    startTime: startParts.time,
    endDate: endParts.date,
    endTime: endParts.time,
  }
}

export function SaleForm({
  initialSale,
  submitLabel,
  isSubmitting,
  submitError,
  disabled = false,
  onSubmit,
}: SaleFormProps) {
  const defaults = initialSale
    ? (() => {
        const startParts = utcIsoToEcuadorDateTimeInputs(initialSale.starts_at)
        const endParts = utcIsoToEcuadorDateTimeInputs(initialSale.ends_at)
        return {
          startDate: startParts.date,
          startTime: startParts.time,
          endDate: endParts.date,
          endTime: endParts.time,
        }
      })()
    : buildDefaultScheduleInputs()

  const [title, setTitle] = useState(initialSale?.title ?? '')
  const [description, setDescription] = useState(initialSale?.description ?? '')
  const [locationText, setLocationText] = useState(initialSale?.location_text ?? '')
  const [startDate, setStartDate] = useState(defaults.startDate)
  const [startTime, setStartTime] = useState(defaults.startTime)
  const [endDate, setEndDate] = useState(defaults.endDate)
  const [endTime, setEndTime] = useState(defaults.endTime)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(
    initialSale?.accepted_payment_methods ?? ['CASH'],
  )
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({})

  const serverFieldErrors = getFieldErrors(submitError)

  function togglePaymentMethod(method: PaymentMethod) {
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((item) => item !== method) : [...prev, method],
    )
    if (clientErrors.accepted_payment_methods) {
      setClientErrors((prev) => ({ ...prev, accepted_payment_methods: '' }))
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedTitle = title.trim()
    const trimmedDescription = description.trim()
    const trimmedLocation = locationText.trim()

    const nextErrors: Record<string, string> = {}
    if (!trimmedTitle) {
      nextErrors.title = 'Ingresa un título claro para la venta.'
    }
    if (!trimmedLocation) {
      nextErrors.location_text = 'Indica el punto exacto de entrega dentro del campus.'
    }

    const startsAtIso = ecuadorInputsToUtcIso(startDate, startTime)
    const endsAtIso = ecuadorInputsToUtcIso(endDate, endTime)

    if (!startsAtIso) {
      nextErrors.starts_at = 'Selecciona fecha y hora de inicio válidas.'
    }
    if (!endsAtIso) {
      nextErrors.ends_at = 'Selecciona fecha y hora de cierre válidas.'
    }
    if (startsAtIso && endsAtIso && Date.parse(endsAtIso) <= Date.parse(startsAtIso)) {
      nextErrors.ends_at = 'La hora de cierre debe ser posterior a la hora de inicio.'
    }
    if (paymentMethods.length === 0) {
      nextErrors.accepted_payment_methods = 'Selecciona al menos un método de pago aceptado.'
    }

    if (Object.keys(nextErrors).length > 0 || !startsAtIso || !endsAtIso) {
      setClientErrors(nextErrors)
      return
    }

    setClientErrors({})
    onSubmit({
      title: trimmedTitle,
      description: trimmedDescription,
      location_text: trimmedLocation,
      starts_at: startsAtIso,
      ends_at: endsAtIso,
      accepted_payment_methods: paymentMethods,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {Boolean(submitError) && (
        <Alert variant="error">{getErrorMessage(submitError)}</Alert>
      )}

      <Input
        label="Título de la venta"
        name="title"
        maxLength={140}
        placeholder="Ej. Brownies de cacao y galletas"
        value={title}
        disabled={disabled || isSubmitting}
        onChange={(event) => {
          setTitle(event.target.value)
          if (clientErrors.title) setClientErrors((prev) => ({ ...prev, title: '' }))
        }}
        error={clientErrors.title || serverFieldErrors.title}
        required
      />

      <Textarea
        label="Descripción (opcional)"
        name="description"
        maxLength={2000}
        rows={3}
        placeholder="Describe brevemente qué ofreces o detalles de entrega."
        hint={`${description.trim().length}/2000 caracteres`}
        value={description}
        disabled={disabled || isSubmitting}
        onChange={(event) => setDescription(event.target.value)}
        error={clientErrors.description || serverFieldErrors.description}
      />

      <Input
        label="Ubicación en campus"
        name="location_text"
        maxLength={255}
        placeholder="Ej. Plazoleta central, Campus Miguel de Cervantes"
        value={locationText}
        disabled={disabled || isSubmitting}
        onChange={(event) => {
          setLocationText(event.target.value)
          if (clientErrors.location_text) {
            setClientErrors((prev) => ({ ...prev, location_text: '' }))
          }
        }}
        error={clientErrors.location_text || serverFieldErrors.location_text}
        required
      />

      <div className="rounded-2xl border border-line bg-canvas p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold text-ink-900">Horario de la venta (hora Ecuador · UTC-5)</p>
          <p className="mt-0.5 text-xs text-ink-500">
            Todas las horas se interpretan en America/Guayaquil y se sincronizan con el servidor.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Fecha de inicio"
            name="start_date"
            type="date"
            value={startDate}
            disabled={disabled || isSubmitting}
            onChange={(event) => {
              setStartDate(event.target.value)
              if (clientErrors.starts_at) setClientErrors((prev) => ({ ...prev, starts_at: '' }))
            }}
            error={clientErrors.starts_at || serverFieldErrors.starts_at}
            required
          />
          <Input
            label="Hora de inicio"
            name="start_time"
            type="time"
            value={startTime}
            disabled={disabled || isSubmitting}
            onChange={(event) => {
              setStartTime(event.target.value)
              if (clientErrors.starts_at) setClientErrors((prev) => ({ ...prev, starts_at: '' }))
            }}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Fecha de cierre"
            name="end_date"
            type="date"
            value={endDate}
            disabled={disabled || isSubmitting}
            onChange={(event) => {
              setEndDate(event.target.value)
              if (clientErrors.ends_at) setClientErrors((prev) => ({ ...prev, ends_at: '' }))
            }}
            error={clientErrors.ends_at || serverFieldErrors.ends_at}
            required
          />
          <Input
            label="Hora de cierre"
            name="end_time"
            type="time"
            value={endTime}
            disabled={disabled || isSubmitting}
            onChange={(event) => {
              setEndTime(event.target.value)
              if (clientErrors.ends_at) setClientErrors((prev) => ({ ...prev, ends_at: '' }))
            }}
            required
          />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink-900">
          Métodos de pago aceptados fuera de U-Trade <span className="text-feedback-error">*</span>
        </legend>
        <p className="text-xs text-ink-500">
          El pago siempre se realiza directamente al retirar en campus.
        </p>

        <div className="grid grid-cols-2 gap-2">
          {PAYMENT_METHOD_OPTIONS.map((option) => {
            const checked = paymentMethods.includes(option.value)
            return (
              <label
                key={option.value}
                className={[
                  'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors',
                  checked
                    ? 'border-brand-700 bg-brand-50 text-brand-900'
                    : 'border-ink-500 bg-surface text-ink-700 hover:bg-canvas',
                  disabled || isSubmitting ? 'cursor-not-allowed opacity-60' : '',
                ].join(' ')}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled || isSubmitting}
                  onChange={() => togglePaymentMethod(option.value)}
                  className="h-4 w-4 accent-brand-700"
                />
                <span>{option.label}</span>
              </label>
            )
          })}
        </div>

        {(clientErrors.accepted_payment_methods || serverFieldErrors.accepted_payment_methods) && (
          <p role="alert" className="text-xs font-medium text-feedback-error">
            {clientErrors.accepted_payment_methods || serverFieldErrors.accepted_payment_methods}
          </p>
        )}
      </fieldset>

      {!disabled && (
        <Button type="submit" fullWidth size="lg" loading={isSubmitting}>
          {submitLabel}
        </Button>
      )}
    </form>
  )
}
