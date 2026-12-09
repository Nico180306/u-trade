import { useId, type InputHTMLAttributes, type Ref } from 'react'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: string
  ref?: Ref<HTMLInputElement>
}

export function Input({
  label,
  error,
  hint,
  id,
  className = '',
  required,
  ref,
  ...props
}: InputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ')

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-slate-800">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-rose-700">
            *
          </span>
        )}
      </label>
      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={[
          'min-h-11 w-full rounded-xl border bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-600',
          'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
          error
            ? 'border-feedback-error focus:border-feedback-error focus-visible:outline-feedback-error'
            : 'border-slate-500 focus:border-brand-700 focus-visible:outline-brand-700',
          'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-xs font-medium text-feedback-error">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-xs text-slate-600">
          {hint}
        </p>
      )}
    </div>
  )
}
