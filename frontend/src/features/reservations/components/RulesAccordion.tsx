import { useId, useState, type ReactNode } from 'react'
import { ChevronDownIcon, ShieldCheckIcon } from '../../../shared/components/icons'

export interface RulesAccordionProps {
  title: string
  /** Línea corta que se muestra solo mientras está cerrado. */
  summary?: string
  children: ReactNode
}

export function RulesAccordion({ title, summary, children }: RulesAccordionProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  return (
    <div className="rounded-2xl bg-canvas">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-brand-700">
          <ShieldCheckIcon className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink-900">{title}</span>
          {summary && !open && <span className="block truncate text-xs text-ink-500">{summary}</span>}
        </span>
        <ChevronDownIcon
          className={`h-5 w-5 shrink-0 text-ink-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <div
        id={panelId}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden">{children}</div>
      </div>
    </div>
  )
}
