import { useId, useState } from 'react'
import { Alert, Button, Sheet, Skeleton } from '../../../shared/components'
import { BellIcon } from '../../../shared/components/icons'
import { Spinner } from '../../../shared/components/Spinner'
import { notify } from '../../../shared/lib/notify'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import {
  useDevicePushState,
  usePushConfig,
  usePushDeviceActions,
  usePushPreferences,
  useUpdatePushPreferences,
} from '../hooks'
import { getNotificationPermission, PushClientError } from '../pushClient'

export interface PushNotificationsSheetProps {
  open: boolean
  onClose: () => void
  isSeller: boolean
}

interface SwitchRowProps {
  title: string
  description: string
  note?: string
  checked: boolean
  disabled?: boolean
  loading?: boolean
  onToggle: (nextChecked: boolean) => void
}

function SwitchRow({
  title,
  description,
  note,
  checked,
  disabled = false,
  loading = false,
  onToggle,
}: SwitchRowProps) {
  const titleId = useId()
  const descId = useId()

  return (
    <div className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1">
      <div className="min-w-0 flex-1">
        <p id={titleId} className="text-[15px] font-semibold text-ink-900">
          {title}
        </p>
        <p id={descId} className="mt-0.5 text-[13px] leading-snug text-ink-500">
          {description}
        </p>
        {note && <p className="mt-1 text-xs font-medium text-brand-700">{note}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={titleId}
        aria-describedby={descId}
        disabled={disabled || loading}
        onClick={() => onToggle(!checked)}
        className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-end rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className={`relative inline-flex h-7 w-12 items-center rounded-full p-1 transition-colors duration-150 motion-reduce:transition-none ${
            checked ? 'bg-brand-solid' : 'bg-line-strong/45'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 motion-reduce:transition-none ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </span>
      </button>
    </div>
  )
}

export function PushNotificationsSheet({ open, onClose, isSeller }: PushNotificationsSheetProps) {
  const configQuery = usePushConfig(open)
  const serverEnabled = Boolean(configQuery.data?.enabled && configQuery.data?.public_key)
  const preferencesQuery = usePushPreferences(open && serverEnabled)
  const updatePrefsMutation = useUpdatePushPreferences()
  const device = useDevicePushState(open)
  const { enableMutation, disableMutation } = usePushDeviceActions(
    configQuery.data?.public_key ?? '',
  )
  const [actionError, setActionError] = useState<string | null>(null)

  const deviceBusy = enableMutation.isPending || disableMutation.isPending
  const isActiveOnDevice = device.deviceSubscribed && device.permission === 'granted'

  async function handleMasterToggle(nextChecked: boolean) {
    setActionError(null)
    if (nextChecked) {
      try {
        await enableMutation.mutateAsync()
        device.setPermission(getNotificationPermission())
        device.setDeviceSubscribed(true)
        notify.success('Notificaciones activadas en este dispositivo')
      } catch (error) {
        device.setPermission(getNotificationPermission())
        device.setDeviceSubscribed(false)
        if (error instanceof PushClientError) {
          if (error.code === 'PERMISSION_DENIED') {
            setActionError(null)
            return
          }
          setActionError(error.message)
          return
        }
        setActionError(getErrorMessage(error))
      }
      return
    }

    try {
      await disableMutation.mutateAsync()
      device.setDeviceSubscribed(false)
      notify.success('Notificaciones desactivadas en este dispositivo')
    } catch (error) {
      setActionError(getErrorMessage(error))
    }
  }

  function handlePreferenceToggle(
    field: 'notify_active_sales' | 'notify_new_reservations',
    nextValue: boolean,
  ) {
    setActionError(null)
    updatePrefsMutation.mutate(
      { [field]: nextValue },
      {
        onError: (error) => {
          const message = getErrorMessage(error)
          setActionError(message)
          notify.error(message)
        },
      },
    )
  }

  const prefs = preferencesQuery.data
  const notifyActiveSales = prefs?.notify_active_sales ?? true
  const notifyNewReservations = prefs?.notify_new_reservations ?? true
  const activeCount = prefs?.active_subscriptions_count ?? 0

  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismissible={!deviceBusy}
      title="Notificaciones"
      description="Recibe avisos de ventas activas y nuevas reservas en este dispositivo."
    >
      <div className="space-y-4">
        {configQuery.isPending || device.checkingDevice ? (
          <div role="status" aria-live="polite" aria-busy="true" className="space-y-3 py-2">
            <span className="sr-only">Cargando estado de notificaciones…</span>
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : configQuery.isError ? (
          <Alert variant="error" title="No pudimos comprobar el estado de notificaciones">
            <p>{getErrorMessage(configQuery.error)}</p>
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="mt-3"
              onClick={() => void configQuery.refetch()}
            >
              Reintentar
            </Button>
          </Alert>
        ) : !serverEnabled ? (
          <div className="rounded-2xl border border-line bg-canvas p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-ink-500">
                <BellIcon aria-hidden="true" className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-900">
                  Servicio no configurado todavía
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
                  Las notificaciones push aún no están habilitadas en este servidor. Cuando se
                  activen, podrás encenderlas desde aquí.
                </p>
              </div>
            </div>
          </div>
        ) : device.needsIosInstall ? (
          <Alert variant="info" title="Instala U-Trade en tu pantalla de inicio">
            En iPhone y iPad, Safari solo permite notificaciones push desde la app instalada. Toca{' '}
            <strong>Compartir</strong> y elige <strong>Agregar a pantalla de inicio</strong>, luego
            abre U-Trade desde el ícono creado.
          </Alert>
        ) : !device.supported ? (
          <Alert variant="info" title="Navegador sin soporte para notificaciones push">
            Este navegador no admite alertas Web Push. Prueba abrir U-Trade en Chrome, Edge, Firefox
            o Safari actualizado.
          </Alert>
        ) : device.permission === 'denied' ? (
          <Alert variant="warning" title="Notificaciones bloqueadas en tu navegador">
            Bloqueaste el permiso de notificaciones para U-Trade. Para activarlas, abre la
            configuración del sitio (ícono junto a la barra de direcciones), permite{' '}
            <strong>Notificaciones</strong> y recarga la página.
          </Alert>
        ) : (
          <>
            {actionError && <Alert variant="error">{actionError}</Alert>}

            <div className="rounded-2xl border border-line bg-canvas/70 px-4 py-2">
              <SwitchRow
                title="Alertas en este dispositivo"
                description={
                  deviceBusy
                    ? 'Actualizando suscripción…'
                    : isActiveOnDevice
                      ? 'Activas en este navegador.'
                      : 'Desactivadas. Actívalas para recibir avisos al instante.'
                }
                checked={isActiveOnDevice}
                loading={deviceBusy}
                onToggle={(nextChecked) => void handleMasterToggle(nextChecked)}
              />
            </div>

            {deviceBusy && (
              <div className="flex items-center gap-2 text-xs font-medium text-ink-500">
                <Spinner size="sm" label={null} />
                <span>Guardando configuración…</span>
              </div>
            )}

            {isActiveOnDevice && (
              <div className="space-y-2">
                <h3 className="px-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                  Qué quieres recibir
                </h3>
                <div className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 py-1">
                  <SwitchRow
                    title="Ventas activas en el campus"
                    description="Avísame cuando haya una nueva venta disponible."
                    checked={notifyActiveSales}
                    disabled={preferencesQuery.isPending || updatePrefsMutation.isPending}
                    onToggle={(nextValue) =>
                      handlePreferenceToggle('notify_active_sales', nextValue)
                    }
                  />
                  <SwitchRow
                    title="Nuevas reservas en mis ventas"
                    description="Avísame al instante cuando alguien reserve un producto."
                    note={
                      isSeller
                        ? undefined
                        : 'Solo se enviarán cuando tengas un perfil de vendedor aprobado.'
                    }
                    checked={notifyNewReservations}
                    disabled={preferencesQuery.isPending || updatePrefsMutation.isPending}
                    onToggle={(nextValue) =>
                      handlePreferenceToggle('notify_new_reservations', nextValue)
                    }
                  />
                </div>
                {activeCount > 1 && (
                  <p className="px-1 text-xs text-ink-500">
                    Estas preferencias se sincronizan en tus {activeCount} dispositivos activos.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}
