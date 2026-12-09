import { useId, type ReactNode, type Ref } from 'react'
import { CheckIcon } from '../../../shared/components/icons'

export interface ConsentCheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Se intentó confirmar sin marcar: borde ámbar y vibración. */
  invalid?: boolean
  /** Cambia en cada intento fallido para repetir la vibración. */
  shakeKey?: number
  errorMessage?: string
  ref?: Ref<HTMLInputElement>
  children: ReactNode
}

export function ConsentCheckbox({
  checked,
  onChange,
  invalid = false,
  shakeKey = 0,
  errorMessage,
  ref,
  children,
}: ConsentCheckboxProps) {
  const errorId = useId()

  return (
    <div>
      <label
        key={shakeKey}
        className={[
          'flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl p-4 ring-1 transition-colors duration-200',
          invalid ? 'consent-shake bg-accent-100/60 ring-accent-800' : 'bg-canvas ring-transparent',
        ].join(' ')}
      >
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid && errorMessage ? errorId : undefined}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={[
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors duration-150',
            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500',
            checked ? 'border-brand-700 bg-brand-700' : invalid ? 'border-accent-800 bg-surface' : 'border-line-strong bg-surface',
          ].join(' ')}
        >
          {checked && <CheckIcon className="check-pop h-4 w-4 text-white" strokeWidth={3} />}
        </span>
        <span className="text-[15px] leading-snug text-ink-700">{children}</span>
      </label>
      {invalid && errorMessage && (
        <p id={errorId} className="mt-1.5 px-1 text-xs font-semibold text-accent-800">
          {errorMessage}
        </p>
      )}
    </div>
  )
}
