export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'lg'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-solid text-white hover:bg-brand-solid-hover active:bg-brand-solid-hover disabled:bg-line disabled:text-ink-500',
  secondary:
    'border border-line-strong bg-surface text-ink-900 hover:bg-canvas active:bg-brand-50 disabled:bg-canvas disabled:text-ink-500',
  ghost:
    'bg-transparent text-ink-700 hover:bg-canvas active:bg-brand-50 disabled:text-ink-500',
  danger:
    'bg-danger-solid text-white hover:brightness-90 active:brightness-75 disabled:opacity-50',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-12 px-5 text-base',
}

/** Clases del botón, para dar el mismo estilo a un enlace (`<Link className={buttonClassName(...)}>`). */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
}: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string } = {}): string {
  return [
    'relative inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition duration-150 active:scale-[0.98] disabled:active:scale-100',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
    'cursor-pointer disabled:cursor-not-allowed',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? 'w-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')
}
