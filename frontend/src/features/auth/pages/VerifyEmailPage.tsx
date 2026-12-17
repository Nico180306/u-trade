import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Button, Skeleton } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { buttonClassName } from '../../../shared/components/buttonClassName'
import { MailIcon } from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useRequestBuyerEmailOtp, useVerifyBuyerEmailOtp, type UserMe } from '../../seller-onboarding/api'
import { OtpVerificationCard } from '../../seller-onboarding/components/OtpVerificationCard'
import { useCurrentUser } from '../hooks'

interface VerifyEmailLocationState {
  from?: string
}

export function VerifyEmailPage() {
  usePageTitle('Verificar correo')
  const navigate = useNavigate()
  const location = useLocation()
  const { data: user, isPending, isError, error } = useCurrentUser()
  const requestMutation = useRequestBuyerEmailOtp()
  const verifyMutation = useVerifyBuyerEmailOtp()
  const [completedUser, setCompletedUser] = useState<UserMe | null>(null)

  const from = (location.state as VerifyEmailLocationState | null)?.from
  const nextTarget =
    typeof from === 'string' && from.startsWith('/') && from !== '/verify-email' ? from : '/profile'

  const backButton = <BackButton to="/profile" label="Mi perfil" ariaLabel="Volver a mi perfil" />

  if (isPending) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        {backButton}
        <Skeleton className="h-72 w-full rounded-3xl" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        {backButton}
        <Alert variant="error" title="No se pudo cargar tu cuenta">
          {getErrorMessage(error)}
        </Alert>
      </div>
    )
  }

  if (!user) {
    return null
  }

  const alreadyVerified = user.is_email_verified && !completedUser

  return (
    <div className="mx-auto max-w-md space-y-4">
      {backButton}

      <section className="space-y-5 rounded-3xl bg-surface p-5 shadow-soft">
        <div>
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <MailIcon aria-hidden="true" className="h-6 w-6" />
          </span>
          <h1 className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">
            Verifica tu correo electrónico
          </h1>
          <p className="mt-1 text-sm text-ink-700">
            Confirmar tu correo te permite reservar productos en las ventas del campus.
          </p>
        </div>

        {alreadyVerified ? (
          <div className="space-y-4">
            <Alert variant="success" title="Tu correo ya está verificado">
              Tu dirección <strong>{user.email}</strong> ya está confirmada y lista para reservar.
            </Alert>
            <Link
              to={nextTarget}
              className={buttonClassName({ variant: 'primary', size: 'lg', fullWidth: true })}
            >
              Continuar
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <OtpVerificationCard
              purpose="BUYER_EMAIL"
              targetEmail={user.email}
              autoSend
              onRequestOtp={() => requestMutation.mutateAsync()}
              onVerifyOtp={(code) => verifyMutation.mutateAsync({ code })}
              isRequesting={requestMutation.isPending}
              isVerifying={verifyMutation.isPending}
              requestError={requestMutation.error}
              verifyError={verifyMutation.error}
              onClearErrors={() => {
                requestMutation.reset()
                verifyMutation.reset()
              }}
              onVerified={(updatedUser) => {
                setCompletedUser(updatedUser)
              }}
            />

            {completedUser && (
              <Button
                fullWidth
                size="lg"
                className="h-[52px] rounded-2xl"
                onClick={() => navigate(nextTarget, { replace: true })}
              >
                Continuar
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
