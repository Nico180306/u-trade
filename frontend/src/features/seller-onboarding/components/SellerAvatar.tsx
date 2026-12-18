import { useState } from 'react'

export type SellerAvatarFrame = 'subtle' | 'hero' | 'hero-lg'

export interface SellerAvatarProps {
  ventureName: string
  logoUrl: string | null
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  /** Contorno del avatar: `subtle` sobre tarjetas y `hero` / `hero-lg` sobre cabeceras de marca. */
  frame?: SellerAvatarFrame
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'UT'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

const SIZE_CLASSES: Record<NonNullable<SellerAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-10 w-10 text-xs',
  md: 'h-12 w-12 text-base',
  lg: 'h-16 w-16 text-xl',
  xl: 'h-[72px] w-[72px] text-2xl',
}

const FRAME_CLASSES: Record<SellerAvatarFrame, { image: string; fallback: string }> = {
  subtle: { image: 'ring-1 ring-line', fallback: '' },
  hero: { image: 'ring-2 ring-white', fallback: 'ring-2 ring-white' },
  'hero-lg': { image: 'ring-4 ring-white', fallback: 'ring-4 ring-white' },
}

export function SellerAvatar({ ventureName, logoUrl, size = 'lg', frame = 'subtle' }: SellerAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const sizeClasses = SIZE_CLASSES[size]
  const showImage = Boolean(logoUrl) && failedUrl !== logoUrl
  const frameClass = showImage ? FRAME_CLASSES[frame].image : FRAME_CLASSES[frame].fallback

  return (
    <span
      aria-hidden={showImage ? undefined : true}
      className={[
        sizeClasses,
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full',
        showImage ? '' : 'bg-brand-100 font-bold tracking-tight text-brand-900',
        frameClass,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showImage && logoUrl ? (
        <img
          src={logoUrl}
          alt={`Logo de ${ventureName}`}
          loading={size === 'xs' || size === 'sm' ? 'lazy' : 'eager'}
          decoding="async"
          onError={() => setFailedUrl(logoUrl)}
          className="block h-full w-full rounded-full object-cover"
        />
      ) : (
        getInitials(ventureName)
      )}
    </span>
  )
}
