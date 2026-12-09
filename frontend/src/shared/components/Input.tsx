import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'
import { AlertCircleIcon } from './icons'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: string
  ref?: Ref<HTMLInputElement>
  endAdornment?: ReactNode
}

export function Input({
  label,
  error,
  hint,
  id,
  className = '',
  required,
  ref,
  endAdornment,
  ...props
}: InputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ')

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-semibold text-ink-900">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-feedback-error">
            *
          </span>
        )}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            'min-h-11 w-full rounded-xl border bg-surface px-3.5 text-base text-ink-900 placeholder:text-ink-500',
            'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
            error
              ? 'border-feedback-error focus:border-feedback-error focus-visible:outline-feedback-error'
              : 'border-line-strong focus:border-brand-700 focus-visible:outline-brand-700',
            'disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-500',
            endAdornment ? 'pr-12' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />
        {endAdornment && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-0.5">{endAdornment}</div>
        )}
      </div>
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-xs font-medium text-feedback-error">
          <AlertCircleIcon aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-xs text-ink-500">
          {hint}
        </p>
      )}
    </div>
  )
}
