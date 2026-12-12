import { Link } from 'react-router-dom'
import { PageHero, PageHeroChip } from '../../../../shared/components/PageHero'
import { BadgeCheckIcon, StoreIcon } from '../../../../shared/components/icons'
import { SellerAvatar } from '../../../seller-onboarding/components/SellerAvatar'

export interface SellerHeaderProps {
  ventureName: string
  logoUrl: string | null
}

/** Cabecera de marca de "Mis ventas" con la identidad del emprendimiento (el logo no se altera, solo su contenedor). */
export function SellerHeader({ ventureName, logoUrl }: SellerHeaderProps) {
  return (
    <PageHero
      title="Mis ventas"
      subtitle={ventureName}
      leading={
        <span className="block rounded-full ring-2 ring-white">
          <SellerAvatar ventureName={ventureName} logoUrl={logoUrl} size="md" />
        </span>
      }
      actions={
        <Link
          to="/seller/profile"
          aria-label="Mi emprendimiento"
          className="group flex h-11 w-11 items-center justify-center rounded-full transition duration-150 active:scale-95"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white ring-1 ring-white/25 transition-colors group-hover:bg-white/20">
            <StoreIcon aria-hidden="true" className="h-5 w-5" />
          </span>
        </Link>
      }
    >
      <PageHeroChip>
        <BadgeCheckIcon aria-hidden="true" className="h-3.5 w-3.5" />
        Vendedor UISEK verificado
      </PageHeroChip>
    </PageHero>
  )
}
