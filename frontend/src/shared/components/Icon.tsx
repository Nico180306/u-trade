import type { Icon as PhosphorIcon, IconWeight } from '@phosphor-icons/react'

export type IconSize = 'xs' | 'sm' | 'md' | 'lg'

export interface IconProps {
  /** Componente de Phosphor importado con nombre: `import { Storefront } from '@phosphor-icons/react'`. */
  icon: PhosphorIcon
  size?: IconSize
  weight?: IconWeight
  /** Si el ícono transmite información por sí solo, su texto accesible. Sin él es decorativo. */
  label?: string
  className?: string
}

const PX: Record<IconSize, number> = { xs: 14, sm: 16, md: 20, lg: 24 }

/** Wrapper único de íconos Phosphor: tamaño y peso centralizados; el color sale de `currentColor`. */
export function Icon({ icon: Glyph, size = 'sm', weight = 'bold', label, className = '' }: IconProps) {
  return (
    <Glyph
      size={PX[size]}
      weight={weight}
      color="currentColor"
      className={`shrink-0 ${className}`}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
    />
  )
}
