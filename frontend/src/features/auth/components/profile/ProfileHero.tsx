import { CheckCircle, ShieldStar, Storefront, User, WarningCircle } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { Icon } from '../../../../shared/components/Icon'
import { PageHero, PageHeroChip } from '../../../../shared/components/PageHero'
import { SellerAvatar } from '../../../seller-onboarding/components/SellerAvatar'

export interface ProfileHeroProps {
  fullName: string
  email: string
  isEmailVerified: boolean
  isSeller: boolean
  isStaff: boolean
  /** Avatar editable (foto de perfil). Sin él, se muestran las iniciales. */
  avatar?: ReactNode
}

/** Cabecera de marca del perfil: degradado verde, patrón del logo, avatar y chips de estado. */
export function ProfileHero({ fullName, email, isEmailVerified, isSeller, isStaff, avatar }: ProfileHeroProps) {
  const displayName = fullName.trim() || email.split('@')[0]
  return (
    <PageHero
      size="lg"
      title={displayName}
      subtitle={email}
      leading={
        avatar ?? (
          <span className="rounded-full ring-4 ring-white">
            <SellerAvatar ventureName={displayName} logoUrl={null} size="xl" />
          </span>
        )
      }
    >
      <PageHeroChip>
        <Icon icon={isEmailVerified ? CheckCircle : WarningCircle} size="xs" weight="fill" />
        {isEmailVerified ? 'Correo verificado' : 'Correo sin verificar'}
      </PageHeroChip>
      <PageHeroChip>
        <Icon icon={isSeller ? Storefront : User} size="xs" weight="fill" />
        {isSeller ? 'Vendedor verificado' : 'Comprador'}
      </PageHeroChip>
      {isStaff && (
        <PageHeroChip>
          <Icon icon={ShieldStar} size="xs" weight="fill" />
          Admin
        </PageHeroChip>
      )}
    </PageHero>
  )
}
