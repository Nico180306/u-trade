import { Link } from 'react-router-dom'
import { MailIcon, StoreIcon } from '../../../../shared/components/icons'
import { formatShortDate } from './profileFormat'

export interface VerificationListProps {
  email: string
  isEmailVerified: boolean
  emailVerifiedAt: string | null
  uisekEmail: string | null
  isUisekVerified: boolean
  uisekVerifiedAt: string | null
  onVerifyEmail: () => void
}

const CHIP = 'inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold'
const ACTION =
  'inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-xl px-3 text-sm font-semibold text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.98]'

/** Correo personal (compras) y correo institucional UISEK (ventas), cada uno con su estado. */
export function VerificationList({
  email,
  isEmailVerified,
  emailVerifiedAt,
  uisekEmail,
  isUisekVerified,
  uisekVerifiedAt,
  onVerifyEmail,
}: VerificationListProps) {
  return (
    <ul className="space-y-3">
      <li className="flex items-center gap-3 rounded-2xl bg-canvas p-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <MailIcon aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-500">Correo personal (compras)</p>
          <p className="truncate text-sm font-semibold text-ink-900">{email}</p>
          {isEmailVerified && emailVerifiedAt && (
            <p className="text-xs text-ink-500">Desde el {formatShortDate(emailVerifiedAt)}</p>
          )}
        </div>
        {isEmailVerified ? (
          <span className={`${CHIP} bg-brand-50 text-brand-700`}>Verificado</span>
        ) : (
          <button type="button" onClick={onVerifyEmail} className={ACTION}>
            Verificar
          </button>
        )}
      </li>
      <li className="flex items-center gap-3 rounded-2xl bg-canvas p-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <StoreIcon aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-500">Correo institucional UISEK (ventas)</p>
          <p className="truncate text-sm font-semibold text-ink-900">{uisekEmail || 'No vinculado'}</p>
          {isUisekVerified && uisekVerifiedAt && (
            <p className="text-xs text-ink-500">Desde el {formatShortDate(uisekVerifiedAt)}</p>
          )}
        </div>
        {isUisekVerified ? (
          <span className={`${CHIP} bg-brand-50 text-brand-700`}>Verificado</span>
        ) : (
          <Link to="/become-seller" className={ACTION}>
            Vincular
          </Link>
        )}
      </li>
    </ul>
  )
}
