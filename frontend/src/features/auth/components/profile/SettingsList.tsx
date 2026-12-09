import type { ComponentType, ReactNode, SVGProps } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRightIcon } from '../../../../shared/components/icons'

export interface SettingsRowProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  subtitle?: string
  /** Botón que abre un panel… */
  onClick?: () => void
  /** …o enlace a otra pantalla. */
  to?: string
  /** Contenido a la derecha antes del chevron (ej. un badge). */
  trailing?: ReactNode
}

const ROW =
  'flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition duration-150 hover:bg-canvas active:scale-[0.98]'

export function SettingsRow({ icon: Icon, title, subtitle, onClick, to, trailing }: SettingsRowProps) {
  const content = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink-900">{title}</span>
        {subtitle && <span className="block truncate text-[13px] text-ink-500">{subtitle}</span>}
      </span>
      {trailing}
      <ChevronRightIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-500" />
    </>
  )
  return (
    <li>
      {to ? (
        <Link to={to} className={ROW}>
          {content}
        </Link>
      ) : (
        <button type="button" onClick={onClick} aria-haspopup="dialog" className={ROW}>
          {content}
        </button>
      )}
    </li>
  )
}

export interface SettingsListProps {
  label: string
  children: ReactNode
}

/** Tarjeta tipo "ajustes": filas de 64 px separadas solo por 4 px de aire, sin líneas. */
export function SettingsList({ label, children }: SettingsListProps) {
  return (
    <nav aria-label={label} className="rounded-3xl bg-surface p-2 shadow-soft">
      <ul className="space-y-1">{children}</ul>
    </nav>
  )
}
