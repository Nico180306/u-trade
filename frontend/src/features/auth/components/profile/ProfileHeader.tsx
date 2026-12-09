import type { ReactNode } from 'react'
import { BadgeCheckIcon, StoreIcon, UserIcon } from '../../../../shared/components/icons'
import { SellerAvatar } from '../../../seller-onboarding/components/SellerAvatar'

export interface ProfileHeaderProps {
  fullName: string
  email: string
  isEmailVerified: boolean
  isSeller: boolean
  isStaff: boolean
  /** Avatar editable (foto de perfil). Sin él, se muestran las iniciales. */
  avatar?: ReactNode
}

const CHIP = 'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold'

/** Identidad sobre el fondo de la página: avatar, nombre, correo y chips de estado. */
export function ProfileHeader({ fullName, email, isEmailVerified, isSeller, isStaff, avatar }: ProfileHeaderProps) {
  const displayName = fullName.trim() || email.split('@')[0]
  return (
    <header className="flex items-center gap-4">
      {avatar ?? <SellerAvatar ventureName={displayName} logoUrl={null} size="xl" />}
      <div className="min-w-0">
        <h1 className="truncate font-display text-[22px] leading-tight font-bold tracking-tight text-ink-900">
          {displayName}
        </h1>
        <p className="truncate text-sm text-ink-500">{email}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className={`${CHIP} ${isEmailVerified ? 'bg-brand-50 text-brand-700' : 'bg-accent-100 text-accent-800'}`}>
            <BadgeCheckIcon aria-hidden="true" className="h-3.5 w-3.5" />
            {isEmailVerified ? 'Correo verificado' : 'Correo sin verificar'}
          </span>
          <span className={`${CHIP} bg-canvas text-ink-700 ring-1 ring-line`}>
            {isSeller ? (
              <StoreIcon aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <UserIcon aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {isSeller ? 'Vendedor verificado' : 'Comprador'}
          </span>
          {isStaff && <span className={`${CHIP} bg-canvas text-ink-700 ring-1 ring-line`}>Admin</span>}
        </div>
      </div>
    </header>
  )
}
