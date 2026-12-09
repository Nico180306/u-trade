import type { ReactNode } from 'react'
import { InfoIcon } from './icons'

export interface NoticeBannerProps {
  children: ReactNode
}

/** Aviso ámbar suave de una línea, con ícono de información. */
export function NoticeBanner({ children }: NoticeBannerProps) {
  return (
    <p className="flex items-start gap-2.5 rounded-2xl bg-accent-100/70 px-4 py-3 text-sm leading-snug text-accent-800">
      <InfoIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
