import { useState } from 'react'
import { getInitials } from '../utils/initials'

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'

export interface AvatarProps {
  /** URL de la foto de perfil; sin ella (o si falla al cargar) se muestran las iniciales. */
  src: string | null | undefined
  /** Nombre de la persona: iniciales y texto alternativo. */
  name: string
  size?: AvatarSize
  /** lazy por defecto; usa eager en la cabecera (siempre visible). */
  loading?: 'lazy' | 'eager'
  className?: string
}

const PX: Record<AvatarSize, number> = { xs: 32, sm: 40, md: 48, lg: 64, xl: 72, '2xl': 88 }
const TEXT: Record<AvatarSize, string> = {
  xs: 'text-xs',
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-xl',
  xl: 'text-2xl',
  '2xl': 'text-3xl',
}

/** Foto de perfil personal (no el logo del emprendimiento). Cae a iniciales si no hay foto. */
export function Avatar({ src, name, size = 'md', loading = 'lazy', className = '' }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const px = PX[size]
  const box = { width: px, height: px }

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={`Foto de perfil de ${name}`}
        width={px}
        height={px}
        style={box}
        loading={loading}
        decoding="async"
        onError={() => setFailedSrc(src)}
        className={`shrink-0 rounded-full object-cover shadow-xs ring-2 ring-surface ${className}`}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      style={box}
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold tracking-tight text-brand-900 ${TEXT[size]} ${className}`}
    >
      {getInitials(name)}
    </span>
  )
}
