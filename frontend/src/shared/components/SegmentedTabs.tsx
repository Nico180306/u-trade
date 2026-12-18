import { useRovingTabs } from '../hooks/useRovingTabIndex'

export interface SegmentedTab<T extends string> {
  value: T
  label: string
  count?: number
  /** id del botón, para que el panel lo referencie con aria-labelledby. */
  id: string
}

export interface SegmentedTabsProps<T extends string> {
  tabs: SegmentedTab<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  panelId: string
}

/** Control segmentado de 44 px con un fondo blanco que se desliza a la pestaña activa (200 ms). */
export function SegmentedTabs<T extends string>({ tabs, value, onChange, ariaLabel, panelId }: SegmentedTabsProps<T>) {
  // Flechas, Inicio y Fin cambian de pestaña; solo la activa entra en el orden de Tab (v1.0.1).
  const values = tabs.map((tab) => tab.value)
  const { setTabRef, handleTabKeyDown } = useRovingTabs(values, value, onChange)
  const activeIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.value === value),
  )

  return (
    <div role="tablist" aria-label={ariaLabel} className="relative flex h-11 rounded-full bg-line/60 p-1">
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 rounded-full bg-surface shadow-soft transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.5rem) / ${tabs.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {tabs.map((tab) => {
        const isActive = tab.value === value
        return (
          <button
            key={tab.value}
            ref={setTabRef(tab.value)}
            id={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={panelId}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={handleTabKeyDown}
            className={[
              'relative z-10 flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full px-1.5 text-[13px] whitespace-nowrap transition-colors duration-200 sm:gap-1.5 sm:text-sm',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500',
              isActive ? 'font-semibold text-brand-700' : 'font-medium text-ink-700 hover:text-ink-900',
            ].join(' ')}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={[
                  'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums transition-colors duration-200',
                  isActive ? 'bg-brand-50 text-brand-700' : 'bg-surface/70 text-ink-700',
                ].join(' ')}
              >
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
