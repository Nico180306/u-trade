import { Link } from 'react-router-dom'
import { BadgeCheckIcon, StoreIcon } from '../../../../shared/components/icons'
import { SellerAvatar } from '../../../seller-onboarding/components/SellerAvatar'

export interface SellerHeaderProps {
  ventureName: string
  logoUrl: string | null
}

/** Identidad del emprendimiento sobre el fondo (el logo no se altera, solo su contenedor). */
export function SellerHeader({ ventureName, logoUrl }: SellerHeaderProps) {
  return (
    <header className="flex items-center gap-3">
      <SellerAvatar ventureName={ventureName} logoUrl={logoUrl} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg leading-tight font-bold text-ink-900">{ventureName}</p>
        <span className="mt-1 inline-flex h-6 items-center gap-1 rounded-full bg-brand-50 px-2 text-xs font-semibold text-brand-700">
          <BadgeCheckIcon aria-hidden="true" className="h-3.5 w-3.5" />
          Vendedor UISEK verificado
        </span>
      </div>
      <Link
        to="/seller/profile"
        aria-label="Mi emprendimiento"
        className="group flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition duration-150 active:scale-95"
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink-900 shadow-soft transition-colors group-hover:bg-brand-50">
          <StoreIcon aria-hidden="true" className="h-5 w-5" />
        </span>
      </Link>
    </header>
  )
}
