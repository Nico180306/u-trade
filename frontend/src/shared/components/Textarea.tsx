import { useId, type Ref, type TextareaHTMLAttributes } from 'react'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string
  error?: string
  hint?: string
  ref?: Ref<HTMLTextAreaElement>
}

export function Textarea({
  label,
  error,
  hint,
  id,
  className = '',
  required,
  rows = 4,
  ref,
  ...props
}: TextareaProps) {
  const generatedId = useId()
  const textareaId = id ?? generatedId
  const errorId = `${textareaId}-error`
  const hintId = `${textareaId}-hint`
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ')

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={textareaId} className="text-sm font-medium text-ink-900">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-feedback-error">
            *
          </span>
        )}
      </label>
      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={[
          'min-h-24 w-full rounded-xl border bg-surface px-3.5 py-2.5 text-base text-ink-900 placeholder:text-slate-600',
          'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
          error
            ? 'border-feedback-error focus:border-feedback-error focus-visible:outline-feedback-error'
            : 'border-line-strong focus:border-brand-700 focus-visible:outline-brand-700',
          'disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-500',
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
        <p id={hintId} className="text-xs text-ink-500">
          {hint}
        </p>
      )}
    </div>
  )
}
