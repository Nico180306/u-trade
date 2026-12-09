import { useState } from 'react'
import { formatEcuadorFriendlyDayTime } from '../../../shared/utils/format'

export interface OrderTimelineEvent {
  label: string
  at: string | null
  done: boolean
  /** muted: cancelación (gris, no es un error). warning: no retirado (ámbar). */
  tone?: 'muted' | 'warning'
  /** Resalta el paso (el estado final del pedido). */
  emphasis?: boolean
}

export interface OrderTimelineProps {
  events: OrderTimelineEvent[]
  nowMs: number
  /** Con más pasos que este, se muestran los primeros y un botón "Ver todo". */
  collapseAfter?: number
}

const DOT_CLASSES = {
  done: 'bg-brand-500',
  pending: 'bg-line',
  muted: 'bg-ink-500',
  warning: 'bg-star',
} as const

function friendlyTime(iso: string, nowMs: number): string {
  const moment = formatEcuadorFriendlyDayTime(iso, nowMs)
  return moment ? `${moment.day} ${moment.time}` : ''
}

export function OrderTimeline({ events, nowMs, collapseAfter = 4 }: OrderTimelineProps) {
  const [expanded, setExpanded] = useState(false)
  const isCollapsible = events.length > collapseAfter
  const visibleEvents = isCollapsible && !expanded ? events.slice(0, collapseAfter) : events

  return (
    <section aria-labelledby="order-timeline-title" className="rounded-3xl bg-surface p-5 shadow-soft">
      <h2 id="order-timeline-title" className="text-[17px] font-semibold text-ink-900">
        Historial
      </h2>
      <ol className="mt-4">
        {visibleEvents.map((event, index) => {
          const dot = event.tone ? DOT_CLASSES[event.tone] : event.done ? DOT_CLASSES.done : DOT_CLASSES.pending
          return (
            <li key={event.label} className="relative flex gap-3 pb-5 last:pb-0">
              {index < visibleEvents.length - 1 && (
                <span aria-hidden="true" className="absolute top-3.5 bottom-0 left-[4px] w-0.5 bg-line/70" />
              )}
              <span aria-hidden="true" className={`relative mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
              <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                <p
                  className={[
                    'text-sm',
                    event.emphasis ? 'font-semibold text-ink-900' : event.done ? 'font-medium text-ink-900' : 'text-ink-500',
                  ].join(' ')}
                >
                  {event.label}
                </p>
                {event.at && (
                  <p className="shrink-0 text-[13px] text-ink-500 tabular-nums">{friendlyTime(event.at, nowMs)}</p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {isCollapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-xl px-1 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        >
          {expanded ? 'Ver menos' : `Ver todo (${events.length})`}
        </button>
      )}
    </section>
  )
}
