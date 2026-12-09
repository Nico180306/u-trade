import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'

export interface CodeInputProps {
  /** Solo dígitos, hasta `length`. */
  value: string
  onChange: (value: string) => void
  length?: number
  /** Código incorrecto: borde rojo suave. */
  invalid?: boolean
  /** Cambia en cada error para repetir la sacudida. */
  shakeKey?: number
  disabled?: boolean
  /** id del texto que nombra el grupo (para aria-labelledby). */
  labelId: string
  describedBy?: string
}

/** 6 casillas con avance automático, retroceso y pegado del código completo. */
export function CodeInput({
  value,
  onChange,
  length = 6,
  invalid = false,
  shakeKey = 0,
  disabled = false,
  labelId,
  describedBy,
}: CodeInputProps) {
  const groupRef = useRef<HTMLDivElement>(null)
  const inputsRef = useRef<Array<HTMLInputElement | null>>([])
  const digits = Array.from({ length }, (_, index) => value[index] ?? '')

  useEffect(() => {
    const node = groupRef.current
    if (!node) return
    if (!invalid || shakeKey <= 0) {
      node.classList.remove('consent-shake')
      return
    }
    node.classList.remove('consent-shake')
    // Reinicia la animación CSS sin desmontar las casillas, preservando el foco al enviar con Enter.
    void node.offsetWidth
    node.classList.add('consent-shake')
  }, [invalid, shakeKey])

  function focusBox(index: number) {
    const target = inputsRef.current[Math.max(0, Math.min(length - 1, index))]
    target?.focus()
    target?.select()
  }

  function writeFrom(index: number, raw: string) {
    if (disabled) return
    const incoming = raw.replace(/\D/g, '')
    if (!incoming) {
      // Teclados de Android borran sin enviar "Backspace": una casilla vacía también es un borrado.
      if (raw === '' && digits[index]) onChange(value.slice(0, index) + value.slice(index + 1))
      return
    }
    // Escribir desde la casilla tocada; si llegan varios dígitos (autocompletar o pegar), se reparten.
    const next = (value.slice(0, index) + incoming + value.slice(index + incoming.length)).slice(0, length)
    onChange(next)
    focusBox(Math.min(index + incoming.length, length - 1))
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return
    if (event.key === 'Backspace') {
      event.preventDefault()
      if (digits[index]) {
        onChange(value.slice(0, index) + value.slice(index + 1))
      } else if (index > 0) {
        onChange(value.slice(0, index - 1) + value.slice(index))
        focusBox(index - 1)
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      focusBox(index - 1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      focusBox(index + 1)
    }
  }

  function handlePaste(index: number, event: ClipboardEvent<HTMLInputElement>) {
    if (disabled) return
    const pasted = event.clipboardData.getData('text')
    if (/\d/.test(pasted)) {
      event.preventDefault()
      writeFrom(index === 0 || pasted.replace(/\D/g, '').length >= length ? 0 : index, pasted)
    }
  }

  return (
    <div
      ref={groupRef}
      role="group"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      onAnimationEnd={() => groupRef.current?.classList.remove('consent-shake')}
      className="flex justify-between gap-2"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            inputsRef.current[index] = node
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]*"
          maxLength={index === 0 ? length : 1}
          value={digit}
          readOnly={disabled}
          aria-disabled={disabled || undefined}
          aria-label={`Dígito ${index + 1} de ${length}`}
          aria-invalid={invalid || undefined}
          onChange={(event) => writeFrom(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          onFocus={(event) => event.target.select()}
          className={[
            'h-14 w-full max-w-12 min-w-0 flex-1 rounded-xl border bg-surface text-center font-mono text-2xl font-bold text-ink-900',
            'transition-colors duration-150 focus:ring-2 focus:outline-none',
            disabled ? 'opacity-60' : '',
            invalid
              ? 'border-feedback-error bg-feedback-error-bg/40 focus:border-feedback-error focus:ring-feedback-error'
              : digit
                ? 'border-brand-500 focus:border-brand-700 focus:ring-brand-500'
                : 'border-line-strong focus:border-brand-700 focus:ring-brand-500',
          ].join(' ')}
        />
      ))}
    </div>
  )
}
