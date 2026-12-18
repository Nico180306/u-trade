import {
  useEffect,
  useId,
  useRef,
  type ComponentType,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SVGProps,
  type TextareaHTMLAttributes,
} from 'react'
import { AlertCircleIcon } from '../../../../shared/components/icons'
import { CONTROL, CONTROL_STATE, LABEL } from './fieldStyles'

/** Mensaje bajo un campo: error en rojo con ícono (anunciado) o ayuda en gris. */
export function FieldMessage({ id, error, hint }: { id: string; error?: string; hint?: ReactNode }) {
  if (error) {
    return (
      <p id={id} aria-live="polite" className="flex items-start gap-1.5 text-[13px] font-medium text-feedback-error">
        <AlertCircleIcon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {error}
      </p>
    )
  }
  return hint ? (
    <p id={id} className="text-[13px] text-ink-500">
      {hint}
    </p>
  ) : null
}

function Counter({ length, max, warn }: { length: number; max: number; warn: boolean }) {
  return (
    <span aria-hidden="true" className={`text-xs tabular-nums ${warn ? 'font-semibold text-accent-800' : 'text-ink-500'}`}>
      {length}/{max}
    </span>
  )
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  label: string
  value: string
  onValueChange: (value: string) => void
  error?: string
  hint?: ReactNode
  /** Ícono dentro del campo, a la izquierda. */
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  /** Con maxLength, se muestra "0/140" dentro del campo. */
  showCounter?: boolean
}

/** Campo de texto de 52 px con etiqueta sin asterisco, contador opcional y error accesible. */
export function TextField({
  label,
  value,
  onValueChange,
  error,
  hint,
  icon: Icon,
  showCounter = false,
  maxLength,
  id,
  className = '',
  ...props
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const messageId = `${inputId}-message`
  const counterVisible = showCounter && typeof maxLength === 'number'

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className={LABEL}>
        {label}
      </label>
      <div className="relative">
        {Icon && <Icon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-ink-500" />}
        <input
          id={inputId}
          value={value}
          maxLength={maxLength}
          onChange={(event) => onValueChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={[CONTROL, CONTROL_STATE(error), 'h-[52px]', Icon ? 'pl-11' : 'pl-4', counterVisible ? 'pr-20' : 'pr-4', className].join(' ')}
          {...props}
        />
        {counterVisible && (
          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2">
            <Counter length={value.length} max={maxLength} warn={value.length > maxLength * 0.9} />
          </span>
        )}
      </div>
      <FieldMessage id={messageId} error={error} hint={hint} />
    </div>
  )
}

export interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  label: ReactNode
  value: string
  onValueChange: (value: string) => void
  maxLength: number
  error?: string
  /** Filas mínimas y máximas: crece sola hasta maxRows. */
  minRows?: number
  maxRows?: number
}

const LINE_HEIGHT_PX = 24

/** Textarea que crece con el texto; el contador aparece al tener texto o foco, y pasa a ámbar desde el 90 %. */
export function TextAreaField({
  label,
  value,
  onValueChange,
  maxLength,
  error,
  minRows = 3,
  maxRows = 6,
  id,
  ...props
}: TextAreaFieldProps) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const messageId = `${fieldId}-message`
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    node.style.height = 'auto'
    const max = maxRows * LINE_HEIGHT_PX + 24
    node.style.height = `${Math.min(node.scrollHeight, max)}px`
    node.style.overflowY = node.scrollHeight > max ? 'auto' : 'hidden'
  }, [value, maxRows])

  return (
    <div className="group flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={fieldId} className={LABEL}>
          {label}
        </label>
        <span className={value ? '' : 'invisible group-focus-within:visible'}>
          <Counter length={value.length} max={maxLength} warn={value.length > maxLength * 0.9} />
        </span>
      </div>
      <textarea
        ref={ref}
        id={fieldId}
        rows={minRows}
        value={value}
        maxLength={maxLength}
        onChange={(event) => onValueChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? messageId : undefined}
        className={[CONTROL, CONTROL_STATE(error), 'resize-none px-4 py-3 leading-6'].join(' ')}
        {...props}
      />
      <FieldMessage id={messageId} error={error} />
    </div>
  )
}

export interface QuickChip {
  label: string
  onSelect: () => void
  selected?: boolean
}

/** Atajos que rellenan campos (ubicaciones usadas antes, "Hoy", "+2 h"…). */
export function QuickChips({ label, chips, disabled = false }: { label: string; chips: QuickChip[]; disabled?: boolean }) {
  if (chips.length === 0) return null
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <button
          key={chip.label}
          type="button"
          disabled={disabled}
          aria-pressed={chip.selected}
          onClick={chip.onSelect}
          className={[
            // 36 px visibles; el ::after amplía la zona tocable a 44 px sin agrandar el chip.
            'relative inline-flex min-h-9 max-w-full cursor-pointer items-center rounded-full px-3 after:absolute after:inset-x-0 after:-inset-y-1 text-[13px] font-semibold transition duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60',
            chip.selected ? 'bg-brand-solid text-white' : 'bg-brand-50 text-brand-700 hover:bg-brand-100',
          ].join(' ')}
        >
          <span className="truncate">{chip.label}</span>
        </button>
      ))}
    </div>
  )
}

export interface FormSectionProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  /** Contenido a la derecha del título (ej. chip "Hora de Ecuador"). */
  aside?: ReactNode
  /** cards: tarjeta blanca propia (Nueva venta). embedded: sin tarjeta, dentro de otra (editar en la gestión). */
  variant?: 'cards' | 'embedded'
  className?: string
  style?: CSSProperties
  children: ReactNode
}

export function FormSection({ icon: Icon, title, aside, variant = 'cards', className = '', style, children }: FormSectionProps) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      style={style}
      className={`${variant === 'cards' ? 'rounded-3xl bg-surface p-5 shadow-soft' : ''} space-y-4 ${className}`}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        <h2 id={headingId} className="min-w-0 flex-1 text-[17px] font-semibold text-ink-900">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}
