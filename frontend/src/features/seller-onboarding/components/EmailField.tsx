import { useId, useState } from 'react'
import { CheckCircleIcon, MailIcon } from '../../../shared/components/icons'

export interface EmailFieldProps {
  label: string
  /** Correo completo (ej. "tu.nombre@uisek.edu.ec"); la persona solo escribe lo de antes del @. */
  value: string
  onChange: (fullEmail: string) => void
  onBlur?: () => void
  domain: string
  error?: string | null
  isValid: boolean
  hint?: string
  disabled?: boolean
}

/** Campo de correo con el dominio fijo como sufijo dentro del input. */
export function EmailField({ label, value, onChange, onBlur, domain, error, isValid, hint, disabled = false }: EmailFieldProps) {
  const inputId = useId()
  const hintId = useId()
  const errorId = useId()
  // Escritorio (mouse): foco automático. En celular no, para no abrir el teclado de golpe.
  const [autoFocusOnDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches,
  )

  const suffix = `@${domain}`
  const localPart = value.toLowerCase().endsWith(suffix) ? value.slice(0, -suffix.length) : value

  function handleChange(raw: string) {
    // Si pegan el correo completo, se conserva lo de antes del @ y el dominio no se duplica.
    const beforeAt = raw.split('@')[0].replace(/\s/g, '')
    onChange(beforeAt ? `${beforeAt}${suffix}` : '')
  }

  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink-900">
        {label}
      </label>
      <div
        className={[
          'flex h-[52px] items-center gap-2 rounded-2xl border bg-surface pr-3 pl-3.5 transition duration-150',
          'focus-within:ring-2',
          error
            ? 'border-feedback-error focus-within:border-feedback-error focus-within:ring-feedback-error'
            : 'border-line-strong focus-within:border-brand-500 focus-within:ring-brand-500',
        ].join(' ')}
      >
        <MailIcon aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-ink-500" />
        <input
          id={inputId}
          type="text"
          name="uisek_email_user"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocusOnDesktop}
          placeholder="tu.nombre"
          value={localPart}
          disabled={disabled}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-ink-900 placeholder:text-ink-500 focus:outline-none"
        />
        <span aria-hidden="true" className="shrink-0 text-base text-ink-500">
          {suffix}
        </span>
        {isValid && !error && <CheckCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-brand-500" />}
      </div>
      {error && (
        <p id={errorId} aria-live="polite" className="text-[13px] font-medium text-feedback-error">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-[13px] text-ink-500">
          {hint}
        </p>
      )}
    </div>
  )
}
