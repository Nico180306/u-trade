import type { ComponentType, MouseEvent, ReactNode, SVGProps } from 'react'
import { Link } from 'react-router-dom'

export interface NavItemProps {
  label: string
  to: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  active: boolean
  /** Sin sesión: en lugar de navegar, se abre el login. */
  onRequireAuth?: () => void
  /** Contenido sobre el ícono (ej. CountBadge). */
  badge?: ReactNode
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void
  /** Nombre accesible cuando difiere de la etiqueta visible (ej. "Pedidos" → "Mis pedidos, 2 pedidos activos"). */
  ariaLabel?: string
  /** Rellena el ícono cuando la pestaña está activa (el corazón de Favoritos). */
  fillWhenActive?: boolean
}

export const NAV_ITEM_CLASS =
  'relative flex h-16 w-full cursor-pointer flex-col items-center justify-start rounded-2xl pt-2 transition duration-150 active:scale-95 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500'

/**
 * Ícono en una caja fija de 32 px que empieza a 8 px del borde (pt-2) + etiqueta de 11 px.
 * Ese 8 px es la misma altura del indicador compartido (NavIndicator): la píldora queda justo detrás.
 */
export function NavItem({
  label,
  to,
  icon: Icon,
  active,
  onRequireAuth,
  badge,
  onNavigate,
  ariaLabel,
  fillWhenActive = false,
}: NavItemProps) {
  const content = (
    <>
      <span className="relative flex h-8 w-14 items-center justify-center">
        {/* key = estado: al activarse se vuelve a montar y el ícono da un saltito junto con la píldora. */}
        <span key={active ? 'on' : 'off'} className={`relative ${active ? 'nav-icon-hop' : ''}`}>
          <Icon
            aria-hidden="true"
            strokeWidth={active ? 2.25 : 1.75}
            className={[
              'h-6 w-6 transition-colors duration-200',
              active ? 'text-brand-700' : 'text-ink-500',
              active && fillWhenActive ? 'fill-current' : '',
            ].join(' ')}
          />
          {badge}
        </span>
      </span>
      <span
        className={`mt-0.5 text-[11px] leading-tight ${active ? 'font-semibold text-brand-700' : 'font-medium text-ink-500'}`}
      >
        {label}
      </span>
    </>
  )

  if (onRequireAuth) {
    return (
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        aria-label={ariaLabel}
        onClick={onRequireAuth}
        className={NAV_ITEM_CLASS}
      >
        {content}
      </button>
    )
  }

  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      aria-label={ariaLabel}
      onClick={onNavigate}
      className={NAV_ITEM_CLASS}
    >
      {content}
    </Link>
  )
}
