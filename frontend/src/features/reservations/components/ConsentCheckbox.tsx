import { useEffect, useId, useRef, type ReactNode, type Ref } from 'react'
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
  const labelRef = useRef<HTMLLabelElement>(null)

  useEffect(() => {
    const node = labelRef.current
    if (!node) return
    if (!invalid || shakeKey <= 0) {
      node.classList.remove('consent-shake')
      return
    }
    node.classList.remove('consent-shake')
    // Reinicia la animación CSS sin desmontar el <label> ni el <input>, preservando el foco.
    void node.offsetWidth
    node.classList.add('consent-shake')
  }, [invalid, shakeKey])

  return (
    <div>
      <label
        ref={labelRef}
        onAnimationEnd={() => labelRef.current?.classList.remove('consent-shake')}
        className={[
          'flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl p-4 ring-1 transition-colors duration-200',
          invalid ? 'bg-accent-100/60 ring-accent-800' : 'bg-canvas ring-transparent',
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
            checked ? 'border-brand-solid bg-brand-solid' : invalid ? 'border-accent-800 bg-surface' : 'border-line-strong bg-surface',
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
