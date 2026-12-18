import { useState } from 'react'
import { Alert, Badge, Button, Countdown, Skeleton } from '../../../shared/components'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useMyPenalties } from '../api'
import { NoShowDisputeModal } from './NoShowDisputeModal'

interface NoShowDisputeCardProps {
  strikeId: string | null
}

const DISPUTE_STATUS_PRESENTATION = {
  OPEN: { label: 'En revisión', variant: 'info' as const },
  APPROVED: { label: 'Aprobada — strike anulado', variant: 'success' as const },
  REJECTED: { label: 'Rechazada', variant: 'warning' as const },
}

export function NoShowDisputeCard({ strikeId }: NoShowDisputeCardProps) {
  const penaltiesQuery = useMyPenalties()
  const [modalOpen, setModalOpen] = useState(false)

  if (penaltiesQuery.isPending) {
    return (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Comprobando plazo de disputa…</span>
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
    )
  }

  if (penaltiesQuery.isError) {
    return (
      <Alert variant="error" title="No se pudo comprobar el plazo de disputa">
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
  const strike = strikeId ? penalties.strikes.find((item) => item.id === strikeId) : undefined
  if (!strike) {
    return (
      <Alert variant="warning" title="No pudimos verificar el plazo">
        <p>
          No encontramos el strike asociado a esta reserva. Vuelve a intentarlo para comprobar si
          aún puedes presentar una disputa.
        </p>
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

  const dispute = strike.dispute
  if (dispute) {
    const presentation = DISPUTE_STATUS_PRESENTATION[dispute.status]
    return (
      <Alert variant={presentation.variant} title="Disputa de No-Show">
        <div className="space-y-1.5 break-words">
          <Badge variant={presentation.variant}>{presentation.label}</Badge>
          <p>{dispute.reason}</p>
          {dispute.resolution_note && (
            <p>
              <strong>Nota de resolución:</strong> {dispute.resolution_note}
            </p>
          )}
          {dispute.resolved_at && (
            <p className="text-xs">
              Resuelta el {formatEcuadorDateTime(dispute.resolved_at)} (hora Ecuador).
            </p>
          )}
        </div>
      </Alert>
    )
  }

  if (strike.voided_at) {
    return (
      <Alert variant="info" title="Strike anulado">
        <p>
          Este strike fue anulado el {formatEcuadorDateTime(strike.voided_at)} (hora Ecuador).
          {strike.void_reason ? ` Motivo: ${strike.void_reason}` : ''}
        </p>
      </Alert>
    )
  }

  const deadlineMs = Date.parse(strike.dispute_deadline_at)
  const serverNowMs = Date.parse(penalties.server_time)
  if (!Number.isFinite(serverNowMs) || !Number.isFinite(deadlineMs)) {
    return (
      <Alert variant="error" title="No pudimos calcular el plazo de disputa">
        Actualiza la página o vuelve a intentarlo más tarde.
      </Alert>
    )
  }

  if (!strike.can_dispute) {
    return (
      <Alert variant="info" title="El plazo para disputar ya cerró">
        El plazo de disputa se cuenta desde la emisión del strike y ya finalizó. Si tienes dudas,
        puedes revisar el historial en tu perfil.
      </Alert>
    )
  }

  return (
    <>
      <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-700/60 dark:bg-amber-950/55">
        <div>
          <h2 className="text-base font-bold text-amber-950 dark:text-amber-50">¿Crees que hubo un error?</h2>
          <p className="mt-1 break-words text-sm leading-relaxed text-amber-900 dark:text-amber-100">
            Puedes disputar este No-Show hasta el{' '}
            <strong>{formatEcuadorDateTime(strike.dispute_deadline_at)} (hora Ecuador)</strong>.
          </p>
          <p className="mt-1 text-sm font-semibold text-amber-950 dark:text-amber-50">
            <Countdown
              targetIso={strike.dispute_deadline_at}
              serverTimeIso={penalties.server_time}
              prefix="Tiempo restante: "
              expiredLabel="Plazo vencido"
              onExpire={() => void penaltiesQuery.refetch()}
            />
          </p>
        </div>

        <Button
          type="button"
          size="lg"
          fullWidth
          className="min-h-11"
          onClick={() => setModalOpen(true)}
        >
          Disputar No-Show
        </Button>
      </section>

      <NoShowDisputeModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        strikeId={strike.id}
        saleTitle={strike.reservation.sale.title}
      />
    </>
  )
}
