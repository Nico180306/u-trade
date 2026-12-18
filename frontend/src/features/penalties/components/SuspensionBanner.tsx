import { Link } from 'react-router-dom'
import { Alert, Button } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { useMyPenalties } from '../api'

interface SuspensionBannerProps {
  enabled: boolean
}

export function SuspensionBanner({ enabled }: SuspensionBannerProps) {
  const penaltiesQuery = useMyPenalties(enabled)

  if (!enabled || penaltiesQuery.isPending) {
    return null
  }

  if (penaltiesQuery.isError) {
    return (
      <div className="mx-auto max-w-2xl px-3 pt-3 sm:px-4">
        <Alert variant="error" title="No pudimos comprobar tu estado de reservas">
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>{getErrorMessage(penaltiesQuery.error)}</p>
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => void penaltiesQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        </Alert>
      </div>
    )
  }

  const suspension = penaltiesQuery.data?.active_suspension
  if (!suspension) {
    return null
  }

  return (
    <div className="mx-auto max-w-2xl px-3 pt-3 sm:px-4">
      <Alert variant="warning" title="Tienes una suspensión temporal para crear reservas">
        <div className="space-y-2 break-words">
          <p>
            No podrás crear nuevas reservas hasta el{' '}
            <strong>{formatEcuadorDateTime(suspension.ends_at)} (hora Ecuador)</strong>. Puedes
            seguir consultando tus pedidos y disputar un No-Show si consideras que hubo un error.
          </p>
          <Link
            to="/profile"
            className="inline-flex min-h-11 items-center font-semibold text-amber-900 underline underline-offset-4 dark:text-amber-100"
          >
            Ver mi perfil y el detalle de la suspensión
          </Link>
        </div>
      </Alert>
    </div>
  )
}
