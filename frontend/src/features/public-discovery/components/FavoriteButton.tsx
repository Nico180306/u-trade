import { useState, type MouseEvent } from 'react'
import { HeartIcon } from '../../../shared/components/icons'
import { useCurrentUser } from '../../auth/hooks'
import { useSavedSale } from '../favorites'

export interface FavoriteButtonProps {
  saleId: string
  saleTitle: string
  className?: string
  /** Si la venta está guardada, se llama en vez de quitarla directamente (p. ej. para ofrecer "Deshacer"). */
  onRemove?: () => void
}

/** Corazón glass de 36 px con área táctil de 44 px. No navega: frena el clic de la tarjeta. */
export function FavoriteButton({ saleId, saleTitle, className = '', onRemove }: FavoriteButtonProps) {
  const { data: user } = useCurrentUser()
  const [isSaved, toggle] = useSavedSale(saleId, user?.id ?? null)
  const [popKey, setPopKey] = useState(0)

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (!isSaved) {
      setPopKey((value) => value + 1)
      navigator.vibrate?.(12)
    }
    if (isSaved && onRemove) {
      onRemove()
      return
    }
    toggle()
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={isSaved}
      aria-label={isSaved ? `Quitar ${saleTitle} de guardados` : `Guardar venta ${saleTitle}`}
      className={`group flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none ${className}`}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 shadow-xs backdrop-blur-md transition duration-150 group-focus-visible:ring-2 group-focus-visible:ring-brand-500 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-surface group-active:scale-90 dark:ring-1 dark:ring-line/70">
        <HeartIcon
          key={popKey}
          className={[
            'h-[18px] w-[18px] transition-colors duration-150',
            isSaved ? 'fill-rose-500 text-rose-500' : 'text-ink-900',
            isSaved && popKey > 0 ? 'heart-pop' : '',
          ].join(' ')}
        />
      </span>
    </button>
  )
}
