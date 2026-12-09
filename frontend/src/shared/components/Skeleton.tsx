export interface SkeletonProps {
  className?: string
}

export function Skeleton({ className = 'h-4 w-full' }: SkeletonProps) {
  // Solo se agrega el radio por defecto si el llamador no trae uno, para que rounded-none/full/2xl no compitan con rounded-lg.
  const radius = /\brounded/.test(className) ? '' : 'rounded-lg'
  return (
    <div
      aria-hidden="true"
      className={['skeleton-shimmer bg-line/70', radius, className].filter(Boolean).join(' ')}
    />
  )
}
