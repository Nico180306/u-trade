import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Alert, Button } from '../../../shared/components'
import {
  ArrowRightIcon,
  CalendarClockIcon,
  CheckIcon,
  GlobeIcon,
  MapPinIcon,
  TagIcon,
  WalletIcon,
} from '../../../shared/components/icons'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import {
  ecuadorInputsToUtcIso,
  utcIsoToEcuadorDateTimeInputs,
} from '../../../shared/utils/format'
import type { PaymentMethod, Sale, SaleCreateRequest } from '../api'
import { PAYMENT_METHOD_OPTIONS } from '../constants'
import { DateTimeRow } from './form/DateTimeRow'
import { FormSection, QuickChips, TextAreaField, TextField } from './form/FormFields'
import {
  addHoursToInputs,
  ecuadorDateInput,
  formatCloseMoment,
  formatDuration,
} from './form/scheduleHelpers'
import { StickyActionBar } from './form/StickyActionBar'
import { SpellingHint } from './SpellingHint'

export interface SaleFormProps {
  initialSale?: Sale
  submitLabel: string
  isSubmitting: boolean
  submitError: unknown
  disabled?: boolean
  onSubmit: (payload: SaleCreateRequest) => void
  /**
   * cards: bloques en tarjetas y botón en una barra fija (Nueva venta).
   * embedded: bloques sin tarjeta y botón al final. Por defecto embedded.
   * sheet: bloques sin tarjeta y "Guardar cambios" fijo abajo, activo solo con cambios (hoja de edición).
   */
  variant?: 'cards' | 'embedded' | 'sheet'
  /** Ubicaciones usadas antes por el vendedor (máx. 3) para rellenar con un toque. */
  locationSuggestions?: string[]
  /** Clave de sessionStorage para no perder lo escrito al salir y volver (solo datos del formulario). */
  draftStorageKey?: string
  /** Nota bajo el botón de la barra fija. */
  footerNote?: string
  /** Solo variant sheet: id del formulario, para que el botón del pie de la hoja lo envíe (atributo form). */
  formId?: string
  /** Solo variant sheet: avisa si se puede guardar y si hay cambios, para pintar el botón del pie. */
  onSheetStateChange?: (state: { canSubmit: boolean; dirty: boolean }) => void
}

const TITLE_MAX = 140
const DESCRIPTION_MAX = 2000

interface FormDraft {
  title: string
  description: string
  locationText: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  paymentMethods: PaymentMethod[]
}

function readDraft(key: string | undefined): Partial<FormDraft> | null {
  if (!key) return null
  try {
    const raw = window.sessionStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Partial<FormDraft>) : null
  } catch {
    return null
  }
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
  variant = 'embedded',
  locationSuggestions = [],
  draftStorageKey,
  footerNote,
  formId: externalFormId,
  onSheetStateChange,
}: SaleFormProps) {
  const generatedFormId = useId()
  const formId = externalFormId ?? generatedFormId
  // Momento en que se abrió el formulario: base para "Hoy", "Mañana" y el aviso de inicio pasado.
  const [openedAtMs] = useState(() => Date.now())
  const descriptionId = `${formId}-description`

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
  // Borrador local (solo Nueva venta): lo escrito vuelve si sales y regresas.
  const [savedDraft] = useState(() => (initialSale ? null : readDraft(draftStorageKey)))

  const [title, setTitle] = useState(savedDraft?.title ?? initialSale?.title ?? '')
  const [description, setDescription] = useState(savedDraft?.description ?? initialSale?.description ?? '')
  const [locationText, setLocationText] = useState(savedDraft?.locationText ?? initialSale?.location_text ?? '')
  const [startDate, setStartDate] = useState(savedDraft?.startDate ?? defaults.startDate)
  const [startTime, setStartTime] = useState(savedDraft?.startTime ?? defaults.startTime)
  const [endDate, setEndDate] = useState(savedDraft?.endDate ?? defaults.endDate)
  const [endTime, setEndTime] = useState(savedDraft?.endTime ?? defaults.endTime)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(
    savedDraft?.paymentMethods ?? initialSale?.accepted_payment_methods ?? ['CASH'],
  )
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({})
  // Campos que la persona ya dejó: solo ahí se muestran errores (nunca mientras escribe).
  const [touched, setTouched] = useState<Record<string, boolean>>({})

  const serverFieldErrors = getFieldErrors(submitError)
  const isCards = variant === 'cards'
  const isSheet = variant === 'sheet'
  const sectionVariant = isCards ? 'cards' : 'embedded'
  // Aviso al intentar quitar el último método de pago (no se deja la venta sin ninguno).
  const [lastMethodHint, setLastMethodHint] = useState(false)
  const fieldsDisabled = disabled || isSubmitting

  useEffect(() => {
    if (!draftStorageKey || initialSale) return
    const draft: FormDraft = { title, description, locationText, startDate, startTime, endDate, endTime, paymentMethods }
    try {
      window.sessionStorage.setItem(draftStorageKey, JSON.stringify(draft))
    } catch {
      // Sin almacenamiento disponible: el formulario funciona igual, solo no se recuerda.
    }
  }, [draftStorageKey, initialSale, title, description, locationText, startDate, startTime, endDate, endTime, paymentMethods])

  // Validez en vivo (para habilitar "Continuar" y el resumen); los mensajes siguen la misma regla que al enviar.
  const startsAtIso = ecuadorInputsToUtcIso(startDate, startTime)
  const endsAtIso = ecuadorInputsToUtcIso(endDate, endTime)
  const scheduleOrderError =
    startsAtIso && endsAtIso && Date.parse(endsAtIso) <= Date.parse(startsAtIso)
      ? 'El cierre debe ser después del inicio.'
      : null
  const isFormValid =
    Boolean(title.trim()) &&
    Boolean(locationText.trim()) &&
    Boolean(startsAtIso) &&
    Boolean(endsAtIso) &&
    !scheduleOrderError &&
    paymentMethods.length > 0
  // Edición: "Guardar cambios" se activa solo si algo cambió respecto de lo guardado.
  const isDirty =
    !initialSale ||
    title !== initialSale.title ||
    description !== (initialSale.description ?? '') ||
    locationText !== initialSale.location_text ||
    startDate !== defaults.startDate ||
    startTime !== defaults.startTime ||
    endDate !== defaults.endDate ||
    endTime !== defaults.endTime ||
    [...paymentMethods].sort().join() !== [...initialSale.accepted_payment_methods].sort().join()
  const canSubmit = isFormValid && (!isSheet || isDirty)

  useEffect(() => {
    onSheetStateChange?.({ canSubmit, dirty: isDirty })
  }, [canSubmit, isDirty, onSheetStateChange])
  const startIsPast = !initialSale && startsAtIso !== null && Date.parse(startsAtIso) < openedAtMs - 60_000

  const visible = (key: string, live: string | null | undefined) =>
    clientErrors[key] || (touched[key] ? live ?? '' : '') || serverFieldErrors[key] || undefined

  const titleError = visible('title', title.trim() ? null : 'Escribe un título para tu venta.')
  const locationError = visible('location_text', locationText.trim() ? null : 'Indica dónde se retira el pedido.')
  const startError = visible('starts_at', startsAtIso ? null : 'Elige fecha y hora de inicio.')
  const endError = visible('ends_at', endsAtIso ? scheduleOrderError : 'Elige fecha y hora de cierre.')

  function clearError(key: string) {
    if (clientErrors[key]) setClientErrors((prev) => ({ ...prev, [key]: '' }))
  }

  function togglePaymentMethod(method: PaymentMethod) {
    if (paymentMethods.length === 1 && paymentMethods[0] === method) {
      setLastMethodHint(true)
      return
    }
    setLastMethodHint(false)
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((item) => item !== method) : [...prev, method],
    )
    clearError('accepted_payment_methods')
  }

  function setEnd(next: { date: string; time: string } | null) {
    if (!next) return
    setEndDate(next.date)
    setEndTime(next.time)
    setTouched((prev) => ({ ...prev, ends_at: true }))
    clearError('ends_at')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // En la hoja de edición no se envía si no cambió nada.
    if (isSheet && !isDirty) return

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

    const submitStartsAtIso = ecuadorInputsToUtcIso(startDate, startTime)
    const submitEndsAtIso = ecuadorInputsToUtcIso(endDate, endTime)

    if (!submitStartsAtIso) {
      nextErrors.starts_at = 'Selecciona fecha y hora de inicio válidas.'
    }
    if (!submitEndsAtIso) {
      nextErrors.ends_at = 'Selecciona fecha y hora de cierre válidas.'
    }
    if (submitStartsAtIso && submitEndsAtIso && Date.parse(submitEndsAtIso) <= Date.parse(submitStartsAtIso)) {
      nextErrors.ends_at = 'La hora de cierre debe ser posterior a la hora de inicio.'
    }
    if (paymentMethods.length === 0) {
      nextErrors.accepted_payment_methods = 'Selecciona al menos un método de pago aceptado.'
    }

    if (Object.keys(nextErrors).length > 0 || !submitStartsAtIso || !submitEndsAtIso) {
      setClientErrors(nextErrors)
      focusFirstInvalid(nextErrors)
      return
    }

    setClientErrors({})
    onSubmit({
      title: trimmedTitle,
      description: trimmedDescription,
      location_text: trimmedLocation,
      starts_at: submitStartsAtIso,
      ends_at: submitEndsAtIso,
      accepted_payment_methods: paymentMethods,
    })
  }

  // Con "Continuar" gris: en lugar de no hacer nada, lleva al primer campo pendiente.
  function focusFirstInvalid(errors: Record<string, string>) {
    const order: Array<[string, string]> = [
      ['title', 'title'],
      ['location_text', 'location_text'],
      ['starts_at', 'start_date'],
      ['ends_at', 'end_date'],
      ['accepted_payment_methods', 'payment_method'],
    ]
    const first = order.find(([key]) => errors[key])
    if (!first) return
    const field = document.querySelector<HTMLElement>(`#${CSS.escape(formId)} [name="${first[1]}"]`)
    field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    field?.focus({ preventScroll: true })
  }

  function handleBlockedContinue() {
    setTouched({ title: true, location_text: true, starts_at: true, ends_at: true })
    focusFirstInvalid({
      ...(title.trim() ? {} : { title: '1' }),
      ...(locationText.trim() ? {} : { location_text: '1' }),
      ...(startsAtIso ? {} : { starts_at: '1' }),
      ...(endsAtIso && !scheduleOrderError ? {} : { ends_at: '1' }),
      ...(paymentMethods.length > 0 ? {} : { accepted_payment_methods: '1' }),
    })
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      document.getElementById(descriptionId)?.focus()
    }
  }

  const durationSummary =
    startsAtIso && endsAtIso && !scheduleOrderError
      ? `Dura ${formatDuration(Date.parse(endsAtIso) - Date.parse(startsAtIso))} · Cierra ${formatCloseMoment(endsAtIso)}`
      : null

  const today = ecuadorDateInput(openedAtMs, 0)
  const tomorrow = ecuadorDateInput(openedAtMs, 1)
  const paymentError = clientErrors.accepted_payment_methods || serverFieldErrors.accepted_payment_methods
  const stagger = (index: number) => (isCards ? { animationDelay: `${index * 60}ms` } : undefined)
  const sectionClass = isCards ? 'card-enter' : ''

  return (
    <form id={formId} onSubmit={handleSubmit} className={isCards ? 'space-y-4 pb-36' : 'space-y-6'} noValidate>
      {Boolean(submitError) && <Alert variant="error">{getErrorMessage(submitError)}</Alert>}

      <FormSection icon={TagIcon} title="Qué vendes" variant={sectionVariant} className={sectionClass} style={stagger(0)}>
        <div className="space-y-2">
          <TextField
            label="Título"
            name="title"
            maxLength={TITLE_MAX}
            showCounter
            placeholder="Ej. Brownies de cacao y galletas"
            autoComplete="off"
            autoCapitalize="sentences"
            spellCheck
            enterKeyHint="next"
            value={title}
            disabled={fieldsDisabled}
            onKeyDown={handleTitleKeyDown}
            onBlur={() => setTouched((prev) => ({ ...prev, title: true }))}
            onValueChange={(value) => {
              setTitle(value)
              clearError('title')
            }}
            error={titleError}
          />
          {!disabled && <SpellingHint text={title} onApply={setTitle} />}
        </div>
        <TextAreaField
          id={descriptionId}
          label={
            <>
              Descripción <span className="font-normal text-ink-500">(opcional)</span>
            </>
          }
          name="description"
          maxLength={DESCRIPTION_MAX}
          placeholder="Qué ofreces, sabores, tamaños o detalles de entrega."
          autoComplete="off"
          autoCapitalize="sentences"
          spellCheck
          value={description}
          disabled={fieldsDisabled}
          onValueChange={setDescription}
          error={clientErrors.description || serverFieldErrors.description}
        />
      </FormSection>

      <FormSection icon={MapPinIcon} title="Dónde" variant={sectionVariant} className={sectionClass} style={stagger(1)}>
        <TextField
          label="Punto de retiro"
          name="location_text"
          icon={MapPinIcon}
          maxLength={255}
          placeholder="Ej. Plazoleta central"
          autoComplete="off"
          value={locationText}
          disabled={fieldsDisabled}
          onBlur={() => setTouched((prev) => ({ ...prev, location_text: true }))}
          onValueChange={(value) => {
            setLocationText(value)
            clearError('location_text')
          }}
          error={locationError}
          hint="Elige un lugar visible dentro del campus."
        />
        <QuickChips
          label="Lugares que usaste antes"
          disabled={fieldsDisabled}
          chips={locationSuggestions.slice(0, 3).map((place) => ({
            label: place,
            selected: locationText.trim() === place,
            onSelect: () => {
              setLocationText(place)
              clearError('location_text')
            },
          }))}
        />
      </FormSection>

      <FormSection
        icon={CalendarClockIcon}
        title="Cuándo"
        variant={sectionVariant}
        className={sectionClass}
        style={stagger(2)}
        aside={
          <span
            title="Las horas se guardan en hora de Ecuador (America/Guayaquil)."
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-canvas px-2.5 text-xs font-medium text-ink-700"
          >
            <GlobeIcon aria-hidden="true" className="h-3.5 w-3.5" />
            Hora de Ecuador (UTC-5)
          </span>
        }
      >
        <div className="space-y-2">
          {!disabled && (
            <QuickChips
              label="Atajos para el inicio"
              disabled={fieldsDisabled}
              chips={[
                { label: 'Hoy', selected: startDate === today, onSelect: () => setStartDate(today) },
                { label: 'Mañana', selected: startDate === tomorrow, onSelect: () => setStartDate(tomorrow) },
              ]}
            />
          )}
          <DateTimeRow
            label="Inicia"
            name="start"
            date={startDate}
            time={startTime}
            disabled={fieldsDisabled}
            onDateChange={(value) => {
              setStartDate(value)
              clearError('starts_at')
            }}
            onTimeChange={(value) => {
              setStartTime(value)
              clearError('starts_at')
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, starts_at: true }))}
            error={startError}
            warning={startIsPast && touched.starts_at ? 'La hora de inicio ya pasó. Revísala antes de publicar.' : undefined}
          />
        </div>

        <div className="space-y-2">
          {!disabled && (
            <QuickChips
              label="Atajos para el cierre"
              disabled={fieldsDisabled || !startsAtIso}
              chips={[
                { label: '+2 h', onSelect: () => setEnd(addHoursToInputs(startDate, startTime, 2)) },
                { label: '+4 h', onSelect: () => setEnd(addHoursToInputs(startDate, startTime, 4)) },
                { label: 'Ese día 23:00', onSelect: () => setEnd({ date: startDate, time: '23:00' }) },
              ]}
            />
          )}
          <DateTimeRow
            label="Termina"
            name="end"
            date={endDate}
            time={endTime}
            disabled={fieldsDisabled}
            onDateChange={(value) => {
              setEndDate(value)
              clearError('ends_at')
            }}
            onTimeChange={(value) => {
              setEndTime(value)
              clearError('ends_at')
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, ends_at: true }))}
            error={endError}
          />
        </div>

        {durationSummary && <p className="text-[13px] font-semibold text-brand-700">{durationSummary}</p>}
      </FormSection>

      <FormSection icon={WalletIcon} title="Cómo te pagan" variant={sectionVariant} className={sectionClass} style={stagger(3)}>
        <fieldset className="space-y-2" aria-describedby={`${formId}-payment-hint`}>
          <legend className="sr-only">Métodos de pago aceptados</legend>
          <p id={`${formId}-payment-hint`} className="text-[13px] text-ink-500">
            Te pagan directo al retirar. Elige al menos uno.
          </p>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHOD_OPTIONS.map((option) => {
              const checked = paymentMethods.includes(option.value)
              return (
                <label
                  key={option.value}
                  className={[
                    'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500',
                    checked ? 'bg-brand-700 text-white' : 'bg-surface text-ink-700 ring-1 ring-line-strong hover:bg-canvas',
                    fieldsDisabled ? 'cursor-not-allowed opacity-60' : '',
                  ].join(' ')}
                >
                  <input
                    type="checkbox"
                    name="payment_method"
                    checked={checked}
                    disabled={fieldsDisabled}
                    onChange={() => togglePaymentMethod(option.value)}
                    className="sr-only"
                  />
                  {checked && <CheckIcon aria-hidden="true" className="check-pop -ml-1 h-3.5 w-3.5" />}
                  {option.label}
                </label>
              )
            })}
          </div>
          <p aria-live="polite" className="min-h-5 text-[13px] font-medium text-feedback-error">
            {paymentError || (lastMethodHint ? 'Elige al menos un método.' : '')}
          </p>
        </fieldset>
      </FormSection>

      {!disabled &&
        (isCards ? (
          <StickyActionBar>
            <button
              type="submit"
              // La barra vive en la capa fija (portal) fuera del <form>: lo asocia y mantiene Enter = enviar.
              form={formId}
              aria-disabled={!isFormValid || undefined}
              aria-busy={isSubmitting || undefined}
              disabled={isSubmitting}
              onClick={(event) => {
                if (!isFormValid) {
                  event.preventDefault()
                  handleBlockedContinue()
                }
              }}
              className={[
                'flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl text-base font-semibold transition duration-150 active:scale-[0.98]',
                isFormValid || isSubmitting ? 'bg-brand-700 text-white hover:bg-brand-900' : 'bg-line text-ink-500',
                isSubmitting ? 'cursor-wait' : '',
              ].join(' ')}
            >
              {isSubmitting ? (
                <>
                  <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Guardando...
                </>
              ) : (
                <>
                  {submitLabel}
                  <ArrowRightIcon aria-hidden="true" className="h-5 w-5" />
                </>
              )}
            </button>
            {footerNote && <p className="mt-1.5 text-center text-xs text-ink-500">{footerNote}</p>}
          </StickyActionBar>
        ) : isSheet ? null : (
          <Button type="submit" fullWidth size="lg" className="h-[52px] rounded-2xl" loading={isSubmitting}>
            {submitLabel}
          </Button>
        ))}
    </form>
  )
}
