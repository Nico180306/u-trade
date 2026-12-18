import { CircleHalf, Moon, Sun, type Icon as PhosphorIcon } from '@phosphor-icons/react'
import { useId } from 'react'
import { Icon } from '../../../../shared/components/Icon'
import { useRovingTabs } from '../../../../shared/hooks/useRovingTabIndex'
import { useTheme, type ThemePreference } from '../../../../shared/theme'

interface ThemeOption {
  value: ThemePreference
  label: string
  icon: PhosphorIcon
}

const OPTIONS: readonly ThemeOption[] = [
  { value: 'system', label: 'Sistema', icon: CircleHalf },
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
]

const OPTION_VALUES: readonly ThemePreference[] = OPTIONS.map((option) => option.value)

/**
 * Selector de tema de 3 estados (Sistema | Claro | Oscuro) accesible mediante radiogroup
 * y navegación por flechas. Visible tanto para invitados como para cuentas autenticadas.
 */
export function AppearanceSelector() {
  const { preference, resolvedTheme, systemTheme, setPreference } = useTheme()
  const headingId = useId()
  const descriptionId = useId()
  const { setTabRef, handleTabKeyDown } = useRovingTabs(OPTION_VALUES, preference, setPreference)
  const activeIndex = Math.max(0, OPTION_VALUES.indexOf(preference))

  const subtitle =
    preference === 'system'
      ? `Sigue el ajuste del dispositivo (${systemTheme === 'dark' ? 'Oscuro' : 'Claro'})`
      : preference === 'dark'
        ? 'Tema oscuro fijo en este dispositivo'
        : 'Tema claro fijo en este dispositivo'

  const HeaderGlyph = preference === 'system' ? CircleHalf : resolvedTheme === 'dark' ? Moon : Sun

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-3xl bg-surface p-4 shadow-soft"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <Icon icon={HeaderGlyph} size="md" weight="bold" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-[15px] font-semibold text-ink-900">
            Apariencia
          </h2>
          <p id={descriptionId} className="truncate text-[13px] text-ink-500">
            {subtitle}
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
        className="relative mt-3.5 grid h-11 grid-cols-3 rounded-2xl bg-line/60 p-1"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 rounded-xl bg-surface shadow-soft transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{
            width: `calc((100% - 0.5rem) / ${OPTIONS.length})`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        />
        {OPTIONS.map((option) => {
          const isActive = preference === option.value
          return (
            <button
              key={option.value}
              ref={setTabRef(option.value)}
              type="button"
              role="radio"
              aria-checked={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setPreference(option.value)}
              onKeyDown={handleTabKeyDown}
              className={[
                'relative z-10 flex min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500',
                isActive ? 'font-semibold text-brand-700' : 'font-medium text-ink-700 hover:text-ink-900',
              ].join(' ')}
            >
              <Icon icon={option.icon} size="xs" weight={isActive ? 'fill' : 'bold'} />
              <span className="truncate">{option.label}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
