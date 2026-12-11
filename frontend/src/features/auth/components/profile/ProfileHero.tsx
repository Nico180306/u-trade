import { CheckCircle, ShieldStar, Storefront, User, WarningCircle } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { BrandPattern } from '../../../../shared/components/BrandPattern'
import { Icon } from '../../../../shared/components/Icon'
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

// Chip "glass": blanco al 12 % sobre verde oscuro; texto blanco ≥ 4.5:1 (ver resumen de contraste).
const CHIP =
  'inline-flex h-7 items-center gap-1.5 rounded-full bg-white/12 px-2.5 text-xs font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm'

/** Cabecera de marca del perfil: degradado verde, patrón del logo, avatar y chips de estado. */
export function ProfileHero({ fullName, email, isEmailVerified, isSeller, isStaff, avatar }: ProfileHeroProps) {
  const displayName = fullName.trim() || email.split('@')[0]
  return (
    <header className="relative isolate overflow-hidden rounded-3xl bg-linear-to-br from-brand-900 to-brand-700 px-5 pt-7 pb-6 text-center shadow-soft">
      {/* Patrón solo en la mitad superior: no reduce el contraste de los chips. */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-1/2 [mask-image:linear-gradient(to_bottom,black,transparent)]">
        <BrandPattern opacity={0.08} className="text-white" />
      </div>

      {/* Estrella naranja del logo: decorativa. */}
      <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="absolute top-4 right-5 h-6 w-6 overflow-visible">
        <path
          className="brand-twinkle fill-brand-spark"
          d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z"
        />
      </svg>

      <div className="flex flex-col items-center">
        {avatar ?? (
          <span className="rounded-full ring-4 ring-white">
            <SellerAvatar ventureName={displayName} logoUrl={null} size="xl" />
          </span>
        )}
        <h1 className="mt-4 max-w-full truncate font-display text-2xl leading-tight font-bold tracking-tight text-white">
          {displayName}
        </h1>
        <p className="max-w-full truncate text-sm text-white/85">{email}</p>

        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          <span className={CHIP}>
            <Icon icon={isEmailVerified ? CheckCircle : WarningCircle} size="xs" weight="fill" />
            {isEmailVerified ? 'Correo verificado' : 'Correo sin verificar'}
          </span>
          <span className={CHIP}>
            <Icon icon={isSeller ? Storefront : User} size="xs" weight="fill" />
            {isSeller ? 'Vendedor verificado' : 'Comprador'}
          </span>
          {isStaff && (
            <span className={CHIP}>
              <Icon icon={ShieldStar} size="xs" weight="fill" />
              Admin
            </span>
          )}
        </div>
      </div>
    </header>
  )
}
