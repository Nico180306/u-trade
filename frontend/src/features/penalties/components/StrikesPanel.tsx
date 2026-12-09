import { Button, Skeleton } from '../../../shared/components'
import { AlertTriangleIcon, CheckCircleIcon } from '../../../shared/components/icons'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime } from '../../../shared/utils/format'
import { RulesAccordion } from '../../reservations/components/RulesAccordion'
import { useMyPenalties } from '../api'
import type { NoShowDisputeStatus, PenaltyStrike } from '../api'

const SHORT_DATE = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil',
  day: 'numeric',
  month: 'short',
})

function shortDate(iso: string): string {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? SHORT_DATE.format(ms).replace('.', '') : ''
}

const CHIP = 'inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-semibold'

const DISPUTE_CHIP: Record<NoShowDisputeStatus, { label: string; className: string }> = {
  OPEN: { label: 'En revisión', className: 'bg-canvas text-ink-700 ring-1 ring-line' },
  APPROVED: { label: 'Aprobada', className: 'bg-brand-50 text-brand-700' },
  REJECTED: { label: 'Rechazada', className: 'bg-accent-100 text-accent-800' },
}

// Misma clasificación que BuyerPenaltiesSection (anulado / vigente / fuera de los 30 días).
function strikeChip(strike: PenaltyStrike): { label: string; className: string } {
  if (strike.voided_at) return { label: 'Anulado', className: 'bg-canvas text-ink-700 ring-1 ring-line' }
  if (strike.is_valid) return { label: 'Vigente', className: 'bg-accent-100 text-accent-800' }
  return { label: 'Fuera de los 30 días', className: 'bg-canvas text-ink-700 ring-1 ring-line' }
}

/** Strikes y disputas del comprador: número grande, barra por segmentos, reglas plegadas y listas. */
export function StrikesPanel() {
  const penaltiesQuery = useMyPenalties()

  if (penaltiesQuery.isPending) {
    return (
      <div aria-busy="true" aria-label="Cargando strikes" className="space-y-4">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
    )
  }

  if (penaltiesQuery.isError) {
    return (
      <div role="alert" className="space-y-3 rounded-2xl bg-feedback-error-bg p-4 text-sm text-feedback-error">
        <p>No se pudo cargar tu historial de strikes. {getErrorMessage(penaltiesQuery.error)}</p>
        <Button type="button" variant="secondary" onClick={() => void penaltiesQuery.refetch()}>
          Reintentar
        </Button>
      </div>
    )
  }

  const penalties = penaltiesQuery.data
  const count = penalties.valid_strikes_count
  const threshold = penalties.strike_threshold
  const segmentColor = count === 0 ? 'bg-brand-500' : count >= threshold ? 'bg-feedback-error' : 'bg-star'

  const strikes = [...penalties.strikes].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const disputes = strikes
    .flatMap((strike) => (strike.dispute ? [{ ...strike.dispute, reservation: strike.reservation }] : []))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const isAllClear = strikes.length === 0 && disputes.length === 0 && penalties.pending_no_shows.length === 0

  return (
    <div className="space-y-5">
      <div>
        <p className="font-display text-[28px] leading-tight font-bold text-ink-900 tabular-nums">
          {count} de {threshold} strikes
        </p>
        <div
          role="progressbar"
          aria-label="Strikes vigentes"
          aria-valuemin={0}
          aria-valuemax={threshold}
          aria-valuenow={count}
          className="mt-2 flex gap-1"
        >
          {Array.from({ length: threshold }, (_, index) => (
            <span key={index} className={`h-1.5 flex-1 rounded-full ${index < count ? segmentColor : 'bg-line'}`} />
          ))}
        </div>
        <p className="mt-1.5 text-xs text-ink-500">Últimos {penalties.strike_window_days} días</p>
      </div>

      {penalties.active_suspension && (
        <p role="status" className="flex items-start gap-2.5 rounded-2xl bg-accent-100/70 px-4 py-3 text-sm text-accent-800">
          <AlertTriangleIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-semibold">Suspensión activa.</strong> No podrás crear reservas hasta el{' '}
            {formatEcuadorDateTime(penalties.active_suspension.ends_at)}. Puedes ver tus pedidos y disputar dentro del
            plazo.
          </span>
        </p>
      )}

      <RulesAccordion title="¿Cómo funcionan los strikes?">
        <ul className="space-y-2 px-4 pt-1 pb-4 pl-16 text-sm leading-snug text-ink-700">
          {[
            `${threshold} strikes en ${penalties.strike_window_days} días = suspensión de ${penalties.suspension_days} días para reservar`,
            'Cancelar a tiempo no suma strike',
            'Si el vendedor libera tu reserva, tampoco suma',
          ].map((rule) => (
            <li
              key={rule}
              className="relative before:absolute before:top-[0.5em] before:-left-3 before:h-1.5 before:w-1.5 before:rounded-full before:bg-brand-500"
            >
              {rule}
            </li>
          ))}
        </ul>
      </RulesAccordion>

      {isAllClear ? (
        <p className="flex items-center gap-3 rounded-2xl bg-brand-50/60 p-4 text-sm text-ink-700">
          <CheckCircleIcon aria-hidden="true" className="h-6 w-6 shrink-0 text-brand-500" />
          Todo en orden. No tienes strikes ni disputas.
        </p>
      ) : (
        <>
          {strikes.length > 0 && (
            <section aria-labelledby="strikes-recent" className="space-y-2">
              <h3 id="strikes-recent" className="text-[15px] font-semibold text-ink-900">
                Strikes recientes
              </h3>
              <ul className="space-y-2">
                {strikes.map((strike) => {
                  const chip = strikeChip(strike)
                  return (
                    <li key={strike.id} className="rounded-2xl bg-canvas p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-sm font-semibold break-words text-ink-900">{strike.reservation.sale.title}</p>
                        <span className={`${CHIP} ${chip.className}`}>{chip.label}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {shortDate(strike.created_at)} · Código {strike.reservation.public_code}
                      </p>
                      {strike.voided_at && (
                        <p className="mt-1 text-xs text-ink-700">
                          Anulado el {shortDate(strike.voided_at)}
                          {strike.void_reason ? `: ${strike.void_reason}` : '.'}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {disputes.length > 0 && (
            <section aria-labelledby="disputes-sent" className="space-y-2">
              <h3 id="disputes-sent" className="text-[15px] font-semibold text-ink-900">
                Disputas enviadas
              </h3>
              <ul className="space-y-2">
                {disputes.map((dispute) => {
                  const chip = DISPUTE_CHIP[dispute.status]
                  return (
                    <li key={dispute.id} className="rounded-2xl bg-canvas p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-sm font-semibold break-words text-ink-900">{dispute.reservation.sale.title}</p>
                        <span className={`${CHIP} ${chip.className}`}>{chip.label}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {shortDate(dispute.created_at)} · Código {dispute.reservation.public_code}
                      </p>
                      <p className="mt-1 text-sm break-words text-ink-700">{dispute.reason}</p>
                      {dispute.resolution_note && (
                        <p className="mt-1 text-sm break-words text-ink-700">
                          <span className="font-semibold">Respuesta:</span> {dispute.resolution_note}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {penalties.pending_no_shows.length > 0 && (
            <section aria-labelledby="pending-no-shows" className="space-y-2">
              <h3 id="pending-no-shows" className="text-[15px] font-semibold text-ink-900">
                Ausencias pendientes de registro
              </h3>
              <p className="text-[13px] text-ink-500">Todavía no tienen un strike registrado.</p>
              <ul className="space-y-2">
                {penalties.pending_no_shows.map((pending) => (
                  <li key={pending.reservation_id} className="rounded-2xl bg-canvas p-3">
                    <p className="text-sm font-semibold break-words text-ink-900">{pending.sale.title}</p>
                    <p className="mt-0.5 text-xs text-ink-500">
                      Venta del {shortDate(pending.sale.ends_at)} · Código {pending.public_code}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
