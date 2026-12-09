import type { SaleTimingTone } from '../saleTiming'

export interface StatusChipProps {
  tone: SaleTimingTone
  label: string
}

const DOT_CLASSES: Record<SaleTimingTone, string> = {
  live: 'bg-feedback-success',
  urgent: 'live-dot bg-star',
  soon: 'bg-star',
  ended: 'bg-ink-500',
}

/** Único chip "glass" sobre la foto: estado y tiempo juntos, con punto de color. */
export function StatusChip({ tone, label }: StatusChipProps) {
  return (
    <span
      className={[
        'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold shadow-xs backdrop-blur-md tabular-nums',
        tone === 'urgent' ? 'bg-accent-100/95 text-accent-800' : 'bg-white/85 text-ink-900',
      ].join(' ')}
    >
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT_CLASSES[tone]}`} />
      {label}
    </span>
  )
}
