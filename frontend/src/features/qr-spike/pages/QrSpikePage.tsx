import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Input } from '../../../shared/components'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import {
  formatQrEngineLabel,
  useQrCameraScanner,
  type QrCameraDetection,
} from '../../qr-validation/hooks/useQrCameraScanner'
import { isUtradeQrPayload } from '../../qr-validation/utils/qrSvg'
import { CheckIcon } from '../../../shared/components/icons'

interface ScanDetection {
  rawText: string
  source: 'camera' | 'manual'
  engineLabel: string
  timeToDetectMs: number | null
  frameDecodeMs: number | null
  detectedAtIso: string
}

export function QrSpikePage() {
  usePageTitle('Diagnóstico QR')
  const [lastDetection, setLastDetection] = useState<ScanDetection | null>(null)
  const [manualInput, setManualInput] = useState('')
  const [manualError, setManualError] = useState<string | null>(null)
  const [copiedResult, setCopiedResult] = useState(false)

  const handleCameraDetect = useCallback((detection: QrCameraDetection) => {
    setLastDetection({
      rawText: detection.rawText,
      source: 'camera',
      engineLabel: detection.engineLabel,
      timeToDetectMs: detection.timeToDetectMs,
      frameDecodeMs: detection.frameDecodeMs,
      detectedAtIso: detection.detectedAtIso,
    })
    setCopiedResult(false)
  }, [])

  const {
    videoRef,
    isSecureContext,
    hasMediaDevices,
    nativeSupported,
    enginePreference,
    activeEngine,
    cameraStatus,
    cameraError,
    cameraMeta,
    framesScanned,
    startCamera,
    stopCamera,
    setEnginePreference,
    resetDetectionTimer,
  } = useQrCameraScanner({
    onDetect: handleCameraDetect,
  })

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setManualError(null)
    const normalized = manualInput.trim()
    if (!normalized) {
      setManualError('Ingresa un código manual (ej. UT-7K9P2M) o el texto de un QR.')
      return
    }
    setLastDetection({
      rawText: normalized,
      source: 'manual',
      engineLabel: 'Entrada manual (respaldo)',
      timeToDetectMs: null,
      frameDecodeMs: null,
      detectedAtIso: new Date().toISOString(),
    })
    setCopiedResult(false)
  }

  async function handleCopyDecoded() {
    if (!lastDetection || typeof navigator === 'undefined' || !navigator.clipboard) {
      return
    }
    try {
      await navigator.clipboard.writeText(lastDetection.rawText)
      setCopiedResult(true)
    } catch {
      setCopiedResult(false)
    }
  }

  const isUtradePayload = Boolean(lastDetection && isUtradeQrPayload(lastDetection.rawText))

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-ink-900">
              Spike físico: Escáner QR Móvil
            </h1>
            <Badge variant={cameraStatus === 'scanning' ? 'success' : 'info'}>
              {cameraStatus === 'scanning' ? 'Cámara activa' : 'Diagnóstico'}
            </Badge>
          </div>
          <Link
            to="/bootstrap-check"
            className="inline-flex min-h-11 items-center rounded-xl border border-ink-500 bg-surface px-3 text-xs font-semibold text-ink-900 hover:bg-canvas"
          >
            Volver a /bootstrap-check
          </Link>
        </div>
        <p className="text-sm text-ink-700">
          Valida cámara trasera, decodificación real de QR, latencia en ms y liberación de cámara
          para registrar evidencia en <code>docs/architecture/adr/0002-mobile-qr-scanner.md</code>.
        </p>
      </div>

      {/* Diagnóstico del entorno */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <h2 className="text-sm font-bold text-ink-900">1. Capacidades del navegador</h2>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Badge variant={isSecureContext ? 'success' : 'danger'}>
            {isSecureContext ? 'Contexto seguro (HTTPS)' : 'No HTTPS (bloquea cámara)'}
          </Badge>
          <Badge variant={hasMediaDevices ? 'success' : 'danger'}>
            {hasMediaDevices ? 'getUserMedia disponible' : 'Sin getUserMedia'}
          </Badge>
          <Badge variant={nativeSupported ? 'success' : 'warning'}>
            {nativeSupported === null
              ? 'Comprobando BarcodeDetector…'
              : nativeSupported
                ? 'BarcodeDetector nativo soportado'
                : 'Sin BarcodeDetector (usará qr-scanner)'}
          </Badge>
        </div>

        <div className="mt-3 space-y-2">
          <p className="text-xs font-semibold text-ink-700">
            Motor de decodificación (cambia sin abrir un segundo MediaStream):
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Button
              size="md"
              variant={enginePreference === 'auto' ? 'primary' : 'secondary'}
              onClick={() => void setEnginePreference('auto')}
            >
              Automático
            </Button>
            <Button
              size="md"
              variant={enginePreference === 'native' ? 'primary' : 'secondary'}
              disabled={!nativeSupported}
              onClick={() => void setEnginePreference('native')}
            >
              BarcodeDetector
            </Button>
            <Button
              size="md"
              variant={enginePreference === 'qr-scanner' ? 'primary' : 'secondary'}
              onClick={() => void setEnginePreference('qr-scanner')}
            >
              qr-scanner (Worker)
            </Button>
          </div>
          <p className="text-xs text-ink-500">
            Motor activo actual:{' '}
            <strong className="text-ink-900">{formatQrEngineLabel(activeEngine)}</strong>
          </p>
        </div>
      </section>

      {/* Visor de cámara */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink-900">2. Escáner con cámara trasera</h2>
          {cameraStatus === 'scanning' && (
            <span className="font-mono text-xs text-ink-500">Frames: {framesScanned}</span>
          )}
        </div>

        {cameraError && <Alert variant="error">{cameraError.message}</Alert>}

        <div className="relative overflow-hidden rounded-2xl border border-line bg-slate-950">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="aspect-4/3 w-full object-cover"
          />

          {cameraStatus === 'scanning' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center p-8"
            >
              <div className="h-48 w-48 rounded-2xl border-2 border-brand-100/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}

          {cameraStatus !== 'scanning' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 px-4 text-center text-white">
              <p className="text-sm font-semibold">
                {cameraStatus === 'starting' ? 'Abriendo cámara trasera…' : 'Cámara detenida'}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                Pulsa «Iniciar escáner» y apunta a un código QR.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {cameraStatus === 'scanning' || cameraStatus === 'starting' ? (
            <Button
              variant="danger"
              size="lg"
              fullWidth
              onClick={() => stopCamera('stopped')}
            >
              Detener y liberar cámara
            </Button>
          ) : (
            <Button size="lg" fullWidth onClick={() => void startCamera()}>
              Iniciar escáner QR
            </Button>
          )}
        </div>

        {cameraMeta && (
          <dl className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-canvas p-3 text-xs">
            <div>
              <dt className="text-ink-500">Cámara</dt>
              <dd className="truncate font-semibold text-ink-900">{cameraMeta.label}</dd>
            </div>
            <div>
              <dt className="text-ink-500">Modo / Resolución</dt>
              <dd className="font-mono font-semibold text-ink-900">
                {cameraMeta.facingMode} ({cameraMeta.width}×{cameraMeta.height})
              </dd>
            </div>
          </dl>
        )}
      </section>

      {/* Resultado decodificado */}
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink-900">3. Última lectura registrada</h2>
          {lastDetection && (
            <Badge variant={isUtradePayload ? 'success' : 'info'}>
              {isUtradePayload
                ? 'Formato UTRADE:v1'
                : lastDetection.source === 'manual'
                  ? 'Manual'
                  : 'QR genérico'}
            </Badge>
          )}
        </div>

        {lastDetection ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-brand-100 bg-brand-50 p-3.5">
              <p className="text-xs font-medium text-brand-900">Texto leído</p>
              <p className="mt-1 break-all font-mono text-sm font-semibold text-ink-900">
                {lastDetection.rawText}
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-xl bg-canvas p-3">
                <dt className="text-ink-500">Motor usado</dt>
                <dd className="mt-1 font-semibold text-ink-900">{lastDetection.engineLabel}</dd>
              </div>
              <div className="rounded-xl bg-canvas p-3">
                <dt className="text-ink-500">Tiempo de detección</dt>
                <dd className="mt-1 font-mono font-semibold text-ink-900">
                  {lastDetection.timeToDetectMs !== null
                    ? `${lastDetection.timeToDetectMs} ms`
                    : 'N/A (manual)'}
                </dd>
              </div>
              <div className="rounded-xl bg-canvas p-3">
                <dt className="text-ink-500">Latencia del frame</dt>
                <dd className="mt-1 font-mono font-semibold text-ink-900">
                  {lastDetection.frameDecodeMs !== null
                    ? `${lastDetection.frameDecodeMs} ms`
                    : 'N/A (manual)'}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" fullWidth onClick={() => void handleCopyDecoded()}>
                {copiedResult ? (
                  <>
                    <CheckIcon aria-hidden="true" className="mr-1.5 h-4 w-4" />
                    Texto copiado
                  </>
                ) : (
                  'Copiar texto leído'
                )}
              </Button>
              <span role="status" aria-live="polite" className="sr-only">
                {copiedResult ? 'Texto leído copiado al portapapeles.' : ''}
              </span>
              <Button
                variant="ghost"
                fullWidth
                onClick={() => {
                  setLastDetection(null)
                  setCopiedResult(false)
                  resetDetectionTimer()
                }}
              >
                Limpiar lectura
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-500">
            Todavía no se ha decodificado ningún código QR en esta sesión.
          </p>
        )}
      </section>

      {/* Fallback manual */}
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <div>
          <h2 className="text-sm font-bold text-ink-900">
            4. Respaldo manual (sin cámara o permiso denegado)
          </h2>
          <p className="mt-1 text-xs text-ink-700">
            Simula el ingreso de <code>public_code</code> (ej. <code>UT-7K9P2M</code>) o un payload
            QR cuando la cámara no esté disponible.
          </p>
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-3" noValidate>
          <Input
            label="Código público o payload QR"
            name="manual_qr_code"
            placeholder="Ej. UT-7K9P2M"
            value={manualInput}
            onChange={(event) => {
              setManualInput(event.target.value)
              if (manualError) setManualError(null)
            }}
            error={manualError ?? undefined}
          />
          <Button type="submit" variant="secondary" fullWidth size="md">
            Registrar lectura manual
          </Button>
        </form>
      </section>
    </div>
  )
}
