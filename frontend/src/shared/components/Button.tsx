import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Spinner } from './Spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  loading?: boolean
  children: ReactNode
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-700 text-white hover:bg-brand-900 active:bg-brand-900 disabled:bg-line disabled:text-ink-500',
  secondary:
    'border border-line-strong bg-surface text-ink-900 hover:bg-canvas active:bg-brand-50 disabled:bg-canvas disabled:text-ink-500',
  ghost:
    'bg-transparent text-ink-700 hover:bg-canvas active:bg-brand-50 disabled:text-ink-500',
  danger:
    'bg-feedback-error text-white hover:brightness-90 active:brightness-75 disabled:opacity-50',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-12 px-5 text-base',
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={[
        'relative inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition duration-150 active:scale-[0.98] disabled:active:scale-100',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
        'cursor-pointer disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {/* En carga el spinner va encima y el texto queda transparente (no oculto): el botón no cambia
          de ancho y conserva su nombre accesible; aria-busy + disabled indican la espera. */}
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size="sm" label={null} />
        </span>
      )}
      <span className={loading ? 'opacity-0' : undefined}>{children}</span>
    </button>
  )
}
