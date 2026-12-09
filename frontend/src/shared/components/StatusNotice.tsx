import type { ComponentType, ReactNode, SVGProps } from 'react'

export type StatusNoticeTone = 'success' | 'warning' | 'neutral'

export interface StatusNoticeProps {
  tone: StatusNoticeTone
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  children?: ReactNode
}

const TONE_CLASSES: Record<StatusNoticeTone, { box: string; circle: string }> = {
  success: { box: 'bg-brand-50/60', circle: 'bg-brand-50 text-brand-700' },
  warning: { box: 'bg-accent-100/60', circle: 'bg-accent-100 text-accent-800' },
  neutral: { box: 'bg-canvas', circle: 'bg-surface text-ink-700' },
}

/** El único mensaje de estado de un pedido: ícono en círculo, título corto y una explicación breve. */
export function StatusNotice({ tone, icon: Icon, title, children }: StatusNoticeProps) {
  const classes = TONE_CLASSES[tone]
  return (
    <div role="status" className={`flex items-start gap-3 rounded-2xl p-4 ${classes.box}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${classes.circle}`}>
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="text-[15px] font-semibold text-ink-900">{title}</p>
        {children && <p className="mt-0.5 line-clamp-3 text-[13px] leading-snug text-ink-700">{children}</p>}
      </div>
    </div>
  )
}
