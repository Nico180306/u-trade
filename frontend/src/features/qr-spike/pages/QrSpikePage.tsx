import QrScanner from 'qr-scanner'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Input } from '../../../shared/components'

type EnginePreference = 'auto' | 'native' | 'qr-scanner'
type ActiveEngineKind = 'native' | 'qr-scanner'
type CameraStatus = 'idle' | 'starting' | 'scanning' | 'stopped' | 'error'

interface BarcodeDetectorLike {
  detect(image: ImageBitmapSource): Promise<Array<{ rawValue: string }>>
}

interface BarcodeDetectorConstructorLike {
  new (options?: { formats: string[] }): BarcodeDetectorLike
  getSupportedFormats?: () => Promise<string[]>
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: BarcodeDetectorConstructorLike
}

interface ScanDetection {
  rawText: string
  source: 'camera' | 'manual'
  engineLabel: string
  timeToDetectMs: number | null
  frameDecodeMs: number | null
  detectedAtIso: string
}

interface CameraMetadata {
  label: string
  width: number
  height: number
  facingMode: string
}

const SCAN_INTERVAL_MS = 180
const UTRADE_QR_PREFIX = 'UTRADE:v1:'

function getBarcodeDetectorCtor(): BarcodeDetectorConstructorLike | null {
  if (typeof window === 'undefined') {
    return null
  }
  const ctor = (window as WindowWithBarcodeDetector).BarcodeDetector
  return typeof ctor === 'function' ? ctor : null
}

async function detectNativeQrSupport(): Promise<boolean> {
  const ctor = getBarcodeDetectorCtor()
  if (!ctor) {
    return false
  }
  if (typeof ctor.getSupportedFormats !== 'function') {
    return true
  }
  try {
    const formats = await ctor.getSupportedFormats()
    return formats.includes('qr_code')
  } catch {
    return false
  }
}

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) {
    return
  }
  for (const track of stream.getTracks()) {
    track.stop()
  }
}

function describeCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Permiso de cámara denegado. Habilita el acceso a la cámara en los ajustes del navegador o usa el ingreso manual abajo.'
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No se encontró una cámara disponible en este dispositivo. Puedes usar el ingreso manual abajo.'
      case 'NotReadableError':
      case 'TrackStartError':
        return 'La cámara está siendo usada por otra aplicación o pestaña. Ciérrala e inténtalo nuevamente.'
      case 'OverconstrainedError':
        return 'La cámara trasera solicitada no está disponible con esas restricciones. Intenta nuevamente o usa el ingreso manual.'
      case 'SecurityError':
        return 'El navegador bloqueó la cámara porque la página no se cargó en un contexto HTTPS seguro.'
      default:
        return `No se pudo abrir la cámara (${error.name}). Usa el ingreso manual como respaldo.`
    }
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return 'No se pudo iniciar la cámara. Verifica permisos y conexión HTTPS, o usa el ingreso manual.'
}

function formatEngineLabel(kind: ActiveEngineKind): string {
  return kind === 'native' ? 'BarcodeDetector (nativo)' : 'qr-scanner (fallback Web Worker)'
}

export function QrSpikePage() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const nativeDetectorRef = useRef<BarcodeDetectorLike | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const scanTimerRef = useRef<number | null>(null)
  const sessionIdRef = useRef(0)
  const scanStartedAtRef = useRef<number>(0)
  const activeEngineRef = useRef<ActiveEngineKind>('qr-scanner')
  const isDecodingRef = useRef(false)

  const [nativeSupported, setNativeSupported] = useState<boolean | null>(null)
  const [enginePreference, setEnginePreference] = useState<EnginePreference>('auto')
  const [activeEngine, setActiveEngine] = useState<ActiveEngineKind>('qr-scanner')
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle')
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [cameraMeta, setCameraMeta] = useState<CameraMetadata | null>(null)
  const [lastDetection, setLastDetection] = useState<ScanDetection | null>(null)
  const [framesScanned, setFramesScanned] = useState(0)
  const [manualInput, setManualInput] = useState('')
  const [manualError, setManualError] = useState<string | null>(null)
  const [copiedResult, setCopiedResult] = useState(false)

  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true
  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function')

  const resolveEngineKind = useCallback(
    (preference: EnginePreference, supportsNative: boolean): ActiveEngineKind => {
      if (preference === 'native' && supportsNative) {
        return 'native'
      }
      if (preference === 'qr-scanner') {
        return 'qr-scanner'
      }
      return supportsNative ? 'native' : 'qr-scanner'
    },
    [],
  )

  const disposeWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }
  }, [])

  const clearScanTimer = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current)
      scanTimerRef.current = null
    }
  }, [])

  const stopCamera = useCallback(
    (nextStatus: CameraStatus = 'stopped') => {
      sessionIdRef.current += 1
      clearScanTimer()
      isDecodingRef.current = false
      nativeDetectorRef.current = null
      disposeWorker()

      const activeStream = streamRef.current
      streamRef.current = null
      stopMediaStream(activeStream)

      const video = videoRef.current
      if (video) {
        video.pause()
        video.srcObject = null
      }

      setCameraStatus(nextStatus)
      setCameraMeta(null)
    },
    [clearScanTimer, disposeWorker],
  )

  const ensureEngineReady = useCallback(
    async (kind: ActiveEngineKind): Promise<ActiveEngineKind> => {
      if (kind === 'native') {
        const Ctor = getBarcodeDetectorCtor()
        if (Ctor) {
          disposeWorker()
          nativeDetectorRef.current = new Ctor({ formats: ['qr_code'] })
          activeEngineRef.current = 'native'
          setActiveEngine('native')
          return 'native'
        }
      }

      nativeDetectorRef.current = null
      if (!workerRef.current) {
        try {
          const workerModule = await import('qr-scanner/qr-scanner-worker.min.js')
          workerRef.current = workerModule.createWorker()
        } catch {
          const fallbackEngine = await QrScanner.createQrEngine()
          if (fallbackEngine instanceof Worker) {
            workerRef.current = fallbackEngine
          }
        }
      }
      activeEngineRef.current = 'qr-scanner'
      setActiveEngine('qr-scanner')
      return 'qr-scanner'
    },
    [disposeWorker],
  )

  useEffect(() => {
    let cancelled = false
    void detectNativeQrSupport().then((supported) => {
      if (!cancelled) {
        setNativeSupported(supported)
        setActiveEngine(supported ? 'native' : 'qr-scanner')
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Garantiza liberación total de MediaStream y Web Worker al desmontar la ruta.
  useEffect(() => {
    return () => {
      sessionIdRef.current += 1
      clearScanTimer()
      nativeDetectorRef.current = null
      disposeWorker()
      stopMediaStream(streamRef.current)
      streamRef.current = null
    }
  }, [clearScanTimer, disposeWorker])

  const scheduleNextScan = useCallback(
    (sessionId: number) => {
      const enqueueNextTick = () => {
        clearScanTimer()
        if (sessionIdRef.current !== sessionId) {
          return
        }

        scanTimerRef.current = window.setTimeout(async () => {
          if (sessionIdRef.current !== sessionId) {
            return
          }

          const video = videoRef.current
          if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.paused) {
            enqueueNextTick()
            return
          }

          if (isDecodingRef.current) {
            enqueueNextTick()
            return
          }

          isDecodingRef.current = true
          const frameStart = performance.now()
          let decodedText: string | null = null
          const engineUsed = activeEngineRef.current

          try {
            if (engineUsed === 'native' && nativeDetectorRef.current) {
              const barcodes = await nativeDetectorRef.current.detect(video)
              const firstMatch = barcodes.find(
                (item) => typeof item.rawValue === 'string' && item.rawValue.trim().length > 0,
              )
              if (firstMatch) {
                decodedText = firstMatch.rawValue
              }
            } else {
              if (!canvasRef.current) {
                canvasRef.current = document.createElement('canvas')
              }
              const qrEngine = workerRef.current
              if (qrEngine) {
                const result = await QrScanner.scanImage(video, {
                  qrEngine,
                  canvas: canvasRef.current,
                  returnDetailedScanResult: true,
                })
                if (result.data) {
                  decodedText = result.data
                }
              }
            }
          } catch (error) {
            if (error !== QrScanner.NO_QR_CODE_FOUND) {
              // Si BarcodeDetector falla en tiempo de ejecución (ej. macOS/WebKit), caer al worker sin reabrir cámara.
              if (engineUsed === 'native') {
                await ensureEngineReady('qr-scanner')
              }
            }
          } finally {
            isDecodingRef.current = false
          }

          if (sessionIdRef.current !== sessionId) {
            return
          }

          setFramesScanned((count) => count + 1)

          if (decodedText) {
            const nowPerf = performance.now()
            setLastDetection({
              rawText: decodedText,
              source: 'camera',
              engineLabel: formatEngineLabel(engineUsed),
              timeToDetectMs: Math.max(1, Math.round(nowPerf - scanStartedAtRef.current)),
              frameDecodeMs: Math.max(1, Math.round(nowPerf - frameStart)),
              detectedAtIso: new Date().toISOString(),
            })
            setCopiedResult(false)
            // Reinicia el cronómetro para la siguiente lectura continua.
            scanStartedAtRef.current = nowPerf
          }

          enqueueNextTick()
        }, SCAN_INTERVAL_MS)
      }

      enqueueNextTick()
    },
    [clearScanTimer, ensureEngineReady],
  )

  async function startCamera() {
    setCameraError(null)

    if (!isSecureContext) {
      setCameraStatus('error')
      setCameraError(
        'La cámara requiere HTTPS (o localhost). Abre /spike-qr desde la Preview URL HTTPS de Cloudflare Pages.',
      )
      return
    }

    if (!hasMediaDevices) {
      setCameraStatus('error')
      setCameraError(
        'Este navegador no expone navigator.mediaDevices.getUserMedia(). Usa el ingreso manual.',
      )
      return
    }

    // Garantizar que jamás exista un MediaStream previo activo antes de solicitar uno nuevo.
    stopCamera('starting')
    const currentSessionId = sessionIdRef.current + 1
    sessionIdRef.current = currentSessionId
    setFramesScanned(0)

    const supportsNative = nativeSupported ?? (await detectNativeQrSupport())
    if (sessionIdRef.current !== currentSessionId) {
      return
    }
    setNativeSupported(supportsNative)

    const targetEngine = resolveEngineKind(enginePreference, supportsNative)
    await ensureEngineReady(targetEngine)
    if (sessionIdRef.current !== currentSessionId) {
      return
    }

    let stream: MediaStream | null = null
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
      } catch {
        // Fallback de restricciones si el dispositivo no soporta resolución ideal/facingMode.
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        })
      }

      if (sessionIdRef.current !== currentSessionId) {
        stopMediaStream(stream)
        return
      }

      const video = videoRef.current
      if (!video) {
        stopMediaStream(stream)
        setCameraStatus('error')
        setCameraError('No se pudo vincular el elemento de video de la cámara.')
        return
      }

      streamRef.current = stream
      video.srcObject = stream
      await video.play()

      if (sessionIdRef.current !== currentSessionId) {
        stopCamera('stopped')
        return
      }

      const videoTrack = stream.getVideoTracks()[0]
      const settings = videoTrack?.getSettings?.()
      setCameraMeta({
        label: videoTrack?.label || 'Cámara activa',
        width: settings?.width ?? video.videoWidth,
        height: settings?.height ?? video.videoHeight,
        facingMode: settings?.facingMode || 'environment',
      })

      scanStartedAtRef.current = performance.now()
      setCameraStatus('scanning')
      scheduleNextScan(currentSessionId)
    } catch (error) {
      stopMediaStream(stream)
      if (sessionIdRef.current === currentSessionId) {
        setCameraStatus('error')
        setCameraError(describeCameraError(error))
      }
    }
  }

  async function handleEngineChange(nextPreference: EnginePreference) {
    setEnginePreference(nextPreference)
    const supportsNative = nativeSupported ?? false
    const nextEngine = resolveEngineKind(nextPreference, supportsNative)

    // Si la cámara ya está corriendo, reutilizamos el mismo MediaStream y solo cambiamos el motor.
    if (cameraStatus === 'scanning' && streamRef.current) {
      await ensureEngineReady(nextEngine)
      scanStartedAtRef.current = performance.now()
    } else {
      setActiveEngine(nextEngine)
    }
  }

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

  const isUtradePayload = Boolean(lastDetection?.rawText.startsWith(UTRADE_QR_PREFIX))

  return (
    <div className="space-y-5">
      <header className="space-y-2">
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
            className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink-900 hover:bg-canvas"
          >
            Volver a /bootstrap-check
          </Link>
        </div>
        <p className="text-sm text-ink-700">
          Valida cámara trasera, decodificación real de QR, latencia en ms y liberación de cámara
          para registrar evidencia en <code>docs/architecture/adr/0002-mobile-qr-scanner.md</code>.
        </p>
      </header>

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
              onClick={() => void handleEngineChange('auto')}
            >
              Automático
            </Button>
            <Button
              size="md"
              variant={enginePreference === 'native' ? 'primary' : 'secondary'}
              disabled={!nativeSupported}
              onClick={() => void handleEngineChange('native')}
            >
              BarcodeDetector
            </Button>
            <Button
              size="md"
              variant={enginePreference === 'qr-scanner' ? 'primary' : 'secondary'}
              onClick={() => void handleEngineChange('qr-scanner')}
            >
              qr-scanner (Worker)
            </Button>
          </div>
          <p className="text-xs text-ink-500">
            Motor activo actual: <strong className="text-ink-900">{formatEngineLabel(activeEngine)}</strong>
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

        {cameraError && <Alert variant="error">{cameraError}</Alert>}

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
                {cameraStatus === 'starting'
                  ? 'Abriendo cámara trasera…'
                  : 'Cámara detenida'}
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
            <Button
              size="lg"
              fullWidth
              onClick={() => void startCamera()}
            >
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
              {isUtradePayload ? 'Formato UTRADE:v1' : lastDetection.source === 'manual' ? 'Manual' : 'QR genérico'}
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
                {copiedResult ? '✓ Texto copiado' : 'Copiar texto leído'}
              </Button>
              <Button
                variant="ghost"
                fullWidth
                onClick={() => {
                  setLastDetection(null)
                  setCopiedResult(false)
                  scanStartedAtRef.current = performance.now()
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
