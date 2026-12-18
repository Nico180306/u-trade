import { useState } from 'react'
import { BellIcon, XIcon } from '../../../shared/components/icons'
import { Spinner } from '../../../shared/components/Spinner'
import { notify } from '../../../shared/lib/notify'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { useDevicePushState, usePushConfig, usePushDeviceActions } from '../hooks'
import { getNotificationPermission, PushClientError } from '../pushClient'

export const SELLER_PUSH_PROMPT_DISMISSED_KEY = 'utrade:push-seller-prompt-dismissed'

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(SELLER_PUSH_PROMPT_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeDismissed(): void {
  try {
    window.localStorage.setItem(SELLER_PUSH_PROMPT_DISMISSED_KEY, '1')
  } catch {
    // Ignorar en modos donde localStorage no está disponible.
  }
}

export interface SellerPushPromptCardProps {
  hasActiveSale: boolean
}

/**
 * Invitación discreta y descartable para vendedores con una venta activa.
 * Nunca solicita permiso al montar: solo tras clic explícito en "Activar".
 */
export function SellerPushPromptCard({ hasActiveSale }: SellerPushPromptCardProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed())
  const shouldInspect = hasActiveSale && !dismissed
  const configQuery = usePushConfig(shouldInspect)
  const serverEnabled = Boolean(configQuery.data?.enabled && configQuery.data?.public_key)
  const device = useDevicePushState(shouldInspect && serverEnabled)
  const { enableMutation } = usePushDeviceActions(configQuery.data?.public_key ?? '')

  if (
    !shouldInspect ||
    !serverEnabled ||
    !device.supported ||
    device.needsIosInstall ||
    device.checkingDevice ||
    device.deviceSubscribed ||
    device.permission !== 'default'
  ) {
    return null
  }

  function handleDismiss() {
    writeDismissed()
    setDismissed(true)
  }

  async function handleEnable() {
    try {
      await enableMutation.mutateAsync()
      device.setPermission(getNotificationPermission())
      device.setDeviceSubscribed(true)
      notify.success('Notificaciones activadas para tus ventas')
    } catch (error) {
      device.setPermission(getNotificationPermission())
      if (error instanceof PushClientError) {
        notify.info(error.message)
        return
      }
      notify.error(getErrorMessage(error))
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-brand-700/15 bg-brand-50/75 px-3.5 py-3 shadow-soft">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-brand-700">
        <BellIcon aria-hidden="true" className="h-[18px] w-[18px]" />
      </span>
      <p className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-ink-900">
        Recibe alertas en tu celular cuando te hagan una reserva
      </p>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => void handleEnable()}
          disabled={enableMutation.isPending}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand-solid px-3.5 text-[13px] font-semibold text-white transition duration-150 hover:bg-brand-solid-hover active:scale-[0.98] motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60"
        >
          {enableMutation.isPending && <Spinner size="sm" label={null} />}
          Activar
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          disabled={enableMutation.isPending}
          aria-label="Descartar aviso de notificaciones"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-ink-500 transition duration-150 hover:bg-surface hover:text-ink-900 motion-reduce:transition-none disabled:opacity-50"
        >
          <XIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
