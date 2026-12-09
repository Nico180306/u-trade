import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Alert, Badge, Button, Input, Modal } from '../../../shared/components'
import { useRovingTabs } from '../../../shared/hooks/useRovingTabIndex'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorDateTime, formatUSD } from '../../../shared/utils/format'
import { useValidatePickup, type SellerReservationDetail } from '../api'
import {
  useQrCameraScanner,
  type QrCameraDetection,
  type QrCameraErrorInfo,
} from '../hooks/useQrCameraScanner'
import { isUtradeQrPayload, normalizeManualPublicCode } from '../utils/qrSvg'

type ScannerTab = 'scan' | 'manual'
const SCANNER_TABS: readonly ScannerTab[] = ['scan', 'manual']

export interface PickupQrScannerModalProps {
  open: boolean
  onClose: () => void
  saleId: string
}

interface PickupQrScannerBodyProps {
  saleId: string
  onClose: () => void
}

function PickupQrScannerBody({ saleId, onClose }: PickupQrScannerBodyProps) {
  const [activeTab, setActiveTab] = useState<ScannerTab>('scan')
  const tabsBaseId = useId()
  const scanTabId = `${tabsBaseId}-tab-scan`
  const manualTabId = `${tabsBaseId}-tab-manual`
  const scanPanelId = `${tabsBaseId}-panel-scan`
  const manualPanelId = `${tabsBaseId}-panel-manual`
  const [deliveredReservation, setDeliveredReservation] =
    useState<SellerReservationDetail | null>(null)
  const [nonUtradeNotice, setNonUtradeNotice] = useState<string | null>(null)
  const [scanErrorMessage, setScanErrorMessage] = useState<string | null>(null)
  const [cameraFallbackNotice, setCameraFallbackNotice] = useState<QrCameraErrorInfo | null>(null)
  const [manualCode, setManualCode] = useState('')
  const [manualValidationError, setManualValidationError] = useState<string | null>(null)

  const inFlightGuardRef = useRef(false)
  const stopCameraRef = useRef<(() => void) | null>(null)

  const validateMutation = useValidatePickup(saleId)

  const handleCameraError = useCallback((errorInfo: QrCameraErrorInfo) => {
    if (
      errorInfo.kind === 'permission_denied' ||
      errorInfo.kind === 'no_camera' ||
      errorInfo.kind === 'insecure_context' ||
      errorInfo.kind === 'unsupported'
    ) {
      setCameraFallbackNotice(errorInfo)
      setActiveTab('manual')
    }
  }, [])

  const handleCameraDetect = useCallback(
    (detection: QrCameraDetection) => {
      if (inFlightGuardRef.current) {
        return
      }

      const raw = detection.rawText.trim()
      if (!isUtradeQrPayload(raw)) {
        setNonUtradeNotice(
          'Este código QR no pertenece a U-Trade. Apunta al QR de la reserva del comprador.',
        )
        return
      }

      inFlightGuardRef.current = true
      setNonUtradeNotice(null)
      setScanErrorMessage(null)

      validateMutation.mutate(
        { qr_payload: raw },
        {
          onSuccess: (result) => {
            stopCameraRef.current?.()
            setDeliveredReservation(result)
            inFlightGuardRef.current = false
          },
          onError: (error) => {
            setScanErrorMessage(getErrorMessage(error))
            inFlightGuardRef.current = false
          },
        },
      )
    },
    [validateMutation],
  )

  const isScannerPaused =
    activeTab !== 'scan' ||
    Boolean(deliveredReservation) ||
    Boolean(scanErrorMessage) ||
    validateMutation.isPending

  const {
    videoRef,
    cameraStatus,
    cameraError,
    startCamera,
    stopCamera,
    clearCameraError,
  } = useQrCameraScanner({
    paused: isScannerPaused,
    stopOnVisibilityHidden: true,
    onDetect: handleCameraDetect,
    onError: handleCameraError,
  })

  useEffect(() => {
    stopCameraRef.current = () => stopCamera('stopped')
  }, [stopCamera])

  // Inicia la cámara al mostrar la pestaña de escaneo y libera todos los tracks al salir de ella o desmontar.
  useEffect(() => {
    if (activeTab !== 'scan' || deliveredReservation) {
      return
    }

    const timerId = window.setTimeout(() => {
      void startCamera()
    }, 0)

    return () => {
      window.clearTimeout(timerId)
      stopCamera('stopped')
    }
  }, [activeTab, deliveredReservation, startCamera, stopCamera])

  const handleTabChange = useCallback(
    (nextTab: ScannerTab) => {
      if (nextTab === activeTab) {
        return
      }
      if (nextTab === 'manual') {
        stopCamera('stopped')
      } else {
        clearCameraError()
      }
      setNonUtradeNotice(null)
      setScanErrorMessage(null)
      setManualValidationError(null)
      validateMutation.reset()
      inFlightGuardRef.current = false
      setActiveTab(nextTab)
    },
    [activeTab, clearCameraError, stopCamera, validateMutation],
  )

  const { setTabRef, handleTabKeyDown } = useRovingTabs(SCANNER_TABS, activeTab, handleTabChange)

  function handleCloseModal() {
    stopCamera('stopped')
    onClose()
  }

  function handleRetryScan() {
    setScanErrorMessage(null)
    setNonUtradeNotice(null)
    validateMutation.reset()
    inFlightGuardRef.current = false
    if (cameraStatus !== 'scanning' && cameraStatus !== 'starting') {
      void startCamera()
    }
  }

  function handleScanNext() {
    setDeliveredReservation(null)
    setNonUtradeNotice(null)
    setScanErrorMessage(null)
    setManualCode('')
    setManualValidationError(null)
    validateMutation.reset()
    inFlightGuardRef.current = false
    if (cameraFallbackNotice) {
      setActiveTab('manual')
    } else {
      setActiveTab('scan')
    }
  }

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (validateMutation.isPending) {
      return
    }

    const normalized = normalizeManualPublicCode(manualCode)
    if (!normalized) {
      setManualValidationError('Ingresa el código de la reserva (ej. UT-7K9P2M).')
      return
    }

    setManualValidationError(null)
    setManualCode(normalized)
    validateMutation.mutate(
      {
        sale_id: saleId,
        public_code: normalized,
      },
      {
        onSuccess: (result) => {
          setDeliveredReservation(result)
        },
      },
    )
  }

  if (deliveredReservation) {
    const buyerName = deliveredReservation.buyer.full_name.trim() || 'Comprador'

    return (
      <div className="space-y-4">
        <Alert variant="success" title="¡Entrega confirmada!">
          La reserva <strong>{deliveredReservation.public_code}</strong> quedó marcada como
          entregada.
        </Alert>

        <div className="space-y-3 rounded-2xl border border-line bg-canvas p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-500">Comprador</p>
              <p className="truncate text-sm font-bold text-ink-900">{buyerName}</p>
            </div>
            <Badge variant="success">{deliveredReservation.public_code}</Badge>
          </div>

          <ul className="space-y-1.5 rounded-xl bg-surface p-3 text-xs">
            {deliveredReservation.items.map((line) => (
              <li
                key={line.id}
                className="flex items-center justify-between gap-2 text-ink-900"
              >
                <span className="min-w-0 font-medium">
                  {line.quantity}× {line.item_name_snapshot}
                </span>
                <span className="shrink-0 font-semibold text-ink-700 tabular-nums">
                  {formatUSD(line.unit_price_snapshot)} c/u
                </span>
              </li>
            ))}
            <li className="flex items-center justify-between border-t border-line pt-1.5 font-bold text-ink-900">
              <span>Total acordado</span>
              <span className="text-sm text-brand-700 tabular-nums">
                {formatUSD(deliveredReservation.total_amount_snapshot)}
              </span>
            </li>
          </ul>

          {deliveredReservation.delivered_at && (
            <p className="text-xs text-ink-500">
              Entregada el {formatEcuadorDateTime(deliveredReservation.delivered_at)} (hora
              Ecuador).
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="primary" size="lg" fullWidth onClick={handleScanNext}>
            Escanear siguiente
          </Button>
          <Button type="button" variant="secondary" size="lg" fullWidth onClick={handleCloseModal}>
            Cerrar
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-xs leading-relaxed text-brand-900">
        Confirma que recibiste el pago acordado antes de marcar como entregada.
      </p>

      {/* Selector de pestañas táctil (min-h-11) */}
      <div
        role="tablist"
        aria-label="Modo de validación de entrega"
        className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-slate-100 p-1"
      >
        <button
          ref={setTabRef('scan')}
          id={scanTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'scan'}
          aria-controls={scanPanelId}
          tabIndex={activeTab === 'scan' ? 0 : -1}
          onClick={() => handleTabChange('scan')}
          onKeyDown={handleTabKeyDown}
          className={[
            'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
            activeTab === 'scan'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-700 hover:text-slate-950',
          ].join(' ')}
        >
          Escanear QR
        </button>
        <button
          ref={setTabRef('manual')}
          id={manualTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'manual'}
          aria-controls={manualPanelId}
          tabIndex={activeTab === 'manual' ? 0 : -1}
          onClick={() => handleTabChange('manual')}
          onKeyDown={handleTabKeyDown}
          className={[
            'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700',
            activeTab === 'manual'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-700 hover:text-slate-950',
          ].join(' ')}
        >
          Código manual
        </button>
      </div>

      {activeTab === 'scan' ? (
        <div
          id={scanPanelId}
          role="tabpanel"
          aria-labelledby={scanTabId}
          tabIndex={0}
          className="space-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          {cameraError && <Alert variant="warning">{cameraError.message}</Alert>}

          {nonUtradeNotice && <Alert variant="warning">{nonUtradeNotice}</Alert>}

          {scanErrorMessage && (
            <Alert variant="error" title="No se pudo validar la entrega">
              <p>{scanErrorMessage}</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="secondary" size="md" fullWidth onClick={handleRetryScan}>
                  Escanear de nuevo
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  fullWidth
                  onClick={() => handleTabChange('manual')}
                >
                  Usar código manual
                </Button>
              </div>
            </Alert>
          )}

          <div className="relative overflow-hidden rounded-2xl border border-line bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="aspect-4/3 w-full object-cover"
            />

            {cameraStatus === 'scanning' && !validateMutation.isPending && !scanErrorMessage && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
              >
                <div className="h-44 w-44 max-w-full rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]" />
              </div>
            )}

            {validateMutation.isPending && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 px-4 text-center text-white">
                <span
                  aria-hidden="true"
                  className="h-7 w-7 animate-spin rounded-full border-2 border-white border-t-transparent"
                />
                <p className="mt-2.5 text-sm font-semibold">Validando entrega…</p>
              </div>
            )}

            {!validateMutation.isPending && cameraStatus !== 'scanning' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 px-4 text-center text-white">
                <p className="text-sm font-semibold">
                  {cameraStatus === 'starting'
                    ? 'Abriendo cámara trasera…'
                    : 'Cámara detenida'}
                </p>
                {cameraStatus !== 'starting' && (
                  <div className="mt-3">
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => void startCamera()}
                    >
                      Activar cámara
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="text-center text-xs text-ink-500">
            Centra el QR del comprador dentro del recuadro. La cámara no guarda fotos ni videos.
          </p>
        </div>
      ) : (
        <div
          id={manualPanelId}
          role="tabpanel"
          aria-labelledby={manualTabId}
          tabIndex={0}
          className="space-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          {cameraFallbackNotice && (
            <Alert variant="warning" title="Cámara no disponible">
              <p>{cameraFallbackNotice.message}</p>
              {cameraFallbackNotice.kind === 'permission_denied' && (
                <p className="mt-1 text-xs">
                  Para volver a usarla, habilita el permiso de cámara desde los ajustes del sitio
                  en tu navegador o desde Ajustes del teléfono.
                </p>
              )}
            </Alert>
          )}

          {validateMutation.isError && (
            <Alert variant="error" title="No se pudo validar la entrega">
              {getErrorMessage(validateMutation.error)}
            </Alert>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-3" noValidate>
            <Input
              label="Código público de reserva"
              name="public_code"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={32}
              placeholder="Ej. UT-7K9P2M"
              value={manualCode}
              onChange={(event) => {
                setManualCode(event.target.value.toUpperCase().replace(/\s+/g, ''))
                if (manualValidationError) {
                  setManualValidationError(null)
                }
                if (validateMutation.isError) {
                  validateMutation.reset()
                }
              }}
              error={manualValidationError ?? undefined}
              hint="Se completa automáticamente en mayúsculas con prefijo UT-."
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={validateMutation.isPending}
            >
              Validar entrega
            </Button>
          </form>
        </div>
      )}
    </div>
  )
}

export function PickupQrScannerModal({ open, onClose, saleId }: PickupQrScannerModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Validar entrega"
      description="Escanea el código QR del comprador o ingresa su código manual."
    >
      {open && <PickupQrScannerBody saleId={saleId} onClose={onClose} />}
    </Modal>
  )
}
