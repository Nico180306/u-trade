import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export interface HeaderActionProps {
  to: string
  ariaLabel: string
  children: ReactNode
  className?: string
}

/** Acción circular de 40 px en la barra superior (área táctil de 44 px). */
export function HeaderAction({ to, ariaLabel, children, className = '' }: HeaderActionProps) {
  return (
    <Link
      to={to}
      aria-label={ariaLabel}
      className={`group flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500 ${className}`}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-canvas transition-colors group-hover:bg-brand-50">
        {children}
      </span>
    </Link>
  )
}
