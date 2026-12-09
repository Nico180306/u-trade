import type { ReactNode } from 'react'

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

export interface BadgeProps {
  variant?: BadgeVariant
  children: ReactNode
  className?: string
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-canvas text-ink-700 ring-line',
  success: 'bg-feedback-success-bg text-feedback-success ring-feedback-success/20',
  warning: 'bg-accent-100 text-accent-800 ring-accent-500/30',
  danger: 'bg-feedback-error-bg text-feedback-error ring-feedback-error/20',
  info: 'bg-phase-upcoming/10 text-phase-upcoming ring-phase-upcoming/20',
}

export function Badge({ variant = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset',
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </span>
  )
}
