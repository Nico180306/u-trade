import type { ReactNode } from 'react'

export interface HeroGalleryProps {
  imageUrl: string | null
  alt: string
  /** Chip sobre la foto, abajo a la izquierda (sobre el degradado), por encima de la tarjeta que se monta. */
  overlay?: ReactNode
  /** Control arriba a la izquierda (el botón de volver). */
  topLeft?: ReactNode
}

export function HeroGallery({ imageUrl, alt, overlay, topLeft }: HeroGalleryProps) {
  return (
    <div className="relative -mx-4 -mt-6 overflow-hidden rounded-b-[2rem] sm:mx-0 sm:mt-0 sm:rounded-3xl">
      {imageUrl ? (
        <img src={imageUrl} alt={alt} decoding="async" className="aspect-[16/10] w-full object-cover" />
      ) : (
        <div className="flex aspect-[16/10] w-full items-center justify-center bg-brand-50">
          <p className="font-display text-lg font-semibold text-brand-700">Venta estudiantil</p>
        </div>
      )}
      {imageUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-ink-900/30 to-transparent"
        />
      )}
      {topLeft && <div className="absolute top-5 left-4 sm:top-4">{topLeft}</div>}
      {/* bottom-10: la tarjeta del título (SaleSummaryCard, -mt-12) se monta ~24 px sobre la foto. */}
      {overlay && <div className="absolute bottom-10 left-4">{overlay}</div>}
    </div>
  )
}
