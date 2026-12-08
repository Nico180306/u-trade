import { useState } from 'react'

export interface SellerAvatarProps {
  ventureName: string
  logoUrl: string | null
  size?: 'sm' | 'md' | 'lg'
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'UT'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

const SIZE_CLASSES: Record<NonNullable<SellerAvatarProps['size']>, string> = {
  sm: 'h-10 w-10 text-xs rounded-xl',
  md: 'h-12 w-12 text-base rounded-xl',
  lg: 'h-16 w-16 text-xl rounded-2xl',
}

export function SellerAvatar({ ventureName, logoUrl, size = 'lg' }: SellerAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const sizeClasses = SIZE_CLASSES[size]
  const showImage = Boolean(logoUrl) && failedUrl !== logoUrl

  if (showImage && logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`Logo de ${ventureName}`}
        loading={size === 'sm' ? 'lazy' : 'eager'}
        decoding="async"
        onError={() => setFailedUrl(logoUrl)}
        className={`${sizeClasses} shrink-0 border border-line object-cover`}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClasses} flex shrink-0 items-center justify-center border border-brand-100 bg-brand-100 font-extrabold tracking-tight text-brand-900`}
    >
      {getInitials(ventureName)}
    </div>
  )
}
