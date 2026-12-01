import { Alert, Badge, Button, Skeleton } from '../../../shared/components'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useMyPenalties } from '../api'
import type { NoShowDisputeStatus, PenaltyStrike } from '../api'

const DISPUTE_PRESENTATION: Record<
  NoShowDisputeStatus,
  { label: string; variant: 'info' | 'success' | 'warning' }
> = {
  OPEN: { label: 'En revisión', variant: 'info' },
  APPROVED: { label: 'Aprobada', variant: 'success' },
  REJECTED: { label: 'Rechazada', variant: 'warning' },
}

function getStrikePresentation(strike: PenaltyStrike) {
  if (strike.revoked_at) {
    return { label: 'Revocado', variant: 'neutral' as const }
  }
  if (strike.is_active_in_window) {
    return { label: 'Activo', variant: 'warning' as const }
  }
  return { label: 'Fuera de los últimos 30 días', variant: 'neutral' as const }
}

export function BuyerPenaltiesSection() {
  const penaltiesQuery = useMyPenalties()

  if (penaltiesQuery.isPending) {
    return (
      <section
        aria-label="Cargando strikes y disputas"
        className="space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-xs"
      >
        <Skeleton className="h-7 w-48 rounded-lg" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </section>
    )
  }

  if (penaltiesQuery.isError) {
    return (
      <Alert variant="error" title="No se pudo cargar tu historial de strikes">
        <p>{getErrorMessage(penaltiesQuery.error)}</p>
        <Button
          className="mt-3"
          type="button"
          variant="secondary"
          onClick={() => void penaltiesQuery.refetch()}
        >
          Reintentar
        </Button>
      </Alert>
    )
  }

  const penalties = penaltiesQuery.data
  const recentStrikes = [...penalties.strikes].sort(
    (first, second) => Date.parse(second.issued_at) - Date.parse(first.issued_at),
  )
  const disputes = [...penalties.disputes].sort(
    (first, second) => Date.parse(second.created_at) - Date.parse(first.created_at),
  )

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h2 className="text-lg font-extrabold text-ink-900">Strikes y disputas</h2>
        <p className="mt-1 text-sm text-ink-700">
          Este historial te ayuda a revisar el estado de tus reservas y cualquier disputa enviada.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-canvas p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
          Strikes en los últimos 30 días
        </p>
        <p className="mt-1 text-2xl font-extrabold text-ink-900">
          {penalties.active_strikes_30d} de {penalties.strikes_threshold}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-700">
          Al alcanzar 2 strikes en 30 días se aplica una suspensión de 7 días para crear nuevas
          reservas. Cancelar a tiempo o que el vendedor libere una reserva no suma strikes.
        </p>
      </div>

      {penalties.active_suspension && (
        <Alert variant="warning" title="Suspensión activa">
          <p>
            {penalties.active_suspension.reason} Podrás crear nuevas reservas hasta el{' '}
            <strong>
              {formatEcuadorDateTime(penalties.active_suspension.ends_at)} (hora Ecuador)
            </strong>
            . Puedes consultar tus pedidos y presentar una disputa dentro del plazo correspondiente.
          </p>
        </Alert>
      )}

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-ink-900">Strikes recientes</h3>
        {recentStrikes.length === 0 ? (
          <p className="rounded-xl bg-canvas p-3 text-sm text-ink-700">
            No tienes strikes registrados.
          </p>
        ) : (
          <ul className="space-y-2">
            {recentStrikes.map((strike) => {
              const presentation = getStrikePresentation(strike)
              return (
                <li
                  key={strike.id}
                  className="rounded-xl border border-line bg-canvas p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 break-words text-sm font-semibold text-ink-900">
                      {strike.sale_title}
                    </p>
                    <Badge variant={presentation.variant}>{presentation.label}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-500">
                    Código {strike.public_code} · Emitido el{' '}
                    {formatEcuadorDateTime(strike.issued_at)} (hora Ecuador)
                  </p>
                  {strike.revoked_at && (
                    <p className="mt-1 text-xs leading-relaxed text-ink-700">
                      Revocado el {formatEcuadorDateTime(strike.revoked_at)}
                      {strike.revocation_reason ? `: ${strike.revocation_reason}` : '.'}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-ink-900">Disputas enviadas</h3>
        {disputes.length === 0 ? (
          <p className="rounded-xl bg-canvas p-3 text-sm text-ink-700">
            Aún no has presentado disputas.
          </p>
        ) : (
          <ul className="space-y-2">
            {disputes.map((dispute) => {
              const presentation = DISPUTE_PRESENTATION[dispute.status]
              return (
                <li
                  key={dispute.id}
                  className="rounded-xl border border-line bg-canvas p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 break-words text-sm font-semibold text-ink-900">
                      {dispute.sale_title}
                    </p>
                    <Badge variant={presentation.variant}>{presentation.label}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-500">
                    Código {dispute.public_code} · Enviada el{' '}
                    {formatEcuadorDateTime(dispute.created_at)} (hora Ecuador)
                  </p>
                  <p className="mt-1 break-words text-sm text-ink-700">{dispute.reason}</p>
                  {dispute.resolution_note && (
                    <p className="mt-2 break-words text-sm leading-relaxed text-ink-700">
                      <strong>Nota de resolución:</strong> {dispute.resolution_note}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
