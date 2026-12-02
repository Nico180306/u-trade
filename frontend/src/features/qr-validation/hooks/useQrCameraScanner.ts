import QrScanner from 'qr-scanner'
import { useCallback, useEffect, useRef, useState } from 'react'

export type QrEnginePreference = 'auto' | 'native' | 'qr-scanner'
export type QrActiveEngineKind = 'native' | 'qr-scanner'
export type QrCameraStatus = 'idle' | 'starting' | 'scanning' | 'stopped' | 'error'
export type QrCameraErrorKind =
  | 'permission_denied'
  | 'no_camera'
  | 'camera_busy'
  | 'insecure_context'
  | 'unsupported'
  | 'other'

export interface QrCameraErrorInfo {
  kind: QrCameraErrorKind
  message: string
}

export interface QrCameraMetadata {
  label: string
  width: number
  height: number
  facingMode: string
}

export interface QrCameraDetection {
  rawText: string
  engineKind: QrActiveEngineKind
  engineLabel: string
  timeToDetectMs: number
  frameDecodeMs: number
  detectedAtIso: string
}

export interface UseQrCameraScannerOptions {
  paused?: boolean
  stopOnVisibilityHidden?: boolean
  onDetect?: (detection: QrCameraDetection) => void
  onError?: (error: QrCameraErrorInfo) => void
}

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

const SCAN_INTERVAL_MS = 180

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

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) {
    return
  }
  stream.getTracks().forEach((track) => {
    track.stop()
  })
}

export function formatQrEngineLabel(kind: QrActiveEngineKind): string {
  return kind === 'native' ? 'BarcodeDetector (nativo)' : 'qr-scanner (fallback Web Worker)'
}

function classifyCameraError(error: unknown): QrCameraErrorInfo {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          kind: 'permission_denied',
          message:
            'Permiso de cámara denegado. Puedes ingresar el código manual (UT-XXXXXX) o habilitar la cámara en los ajustes del navegador.',
        }
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return {
          kind: 'no_camera',
          message:
            'No se encontró una cámara disponible en este dispositivo. Usa el ingreso por código manual.',
        }
      case 'NotReadableError':
      case 'TrackStartError':
        return {
          kind: 'camera_busy',
          message:
            'La cámara está siendo usada por otra aplicación o pestaña. Ciérrala e inténtalo nuevamente.',
        }
      case 'OverconstrainedError':
        return {
          kind: 'other',
          message:
            'La cámara trasera solicitada no está disponible con esas restricciones. Intenta nuevamente o usa el ingreso manual.',
        }
      case 'SecurityError':
        return {
          kind: 'insecure_context',
          message:
            'El navegador bloqueó la cámara porque la página no se cargó en un contexto HTTPS seguro.',
        }
      default:
        return {
          kind: 'other',
          message: `No se pudo abrir la cámara (${error.name}). Usa el ingreso manual como respaldo.`,
        }
    }
  }
  if (error instanceof Error && error.message) {
    return {
      kind: 'other',
      message: error.message,
    }
  }
  return {
    kind: 'other',
    message:
      'No se pudo iniciar la cámara. Verifica permisos y conexión HTTPS, o usa el ingreso manual.',
  }
}

export function useQrCameraScanner(options: UseQrCameraScannerOptions = {}) {
  const {
    paused = false,
    stopOnVisibilityHidden = true,
    onDetect,
    onError,
  } = options

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const nativeDetectorRef = useRef<BarcodeDetectorLike | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const scanTimerRef = useRef<number | null>(null)
  const sessionIdRef = useRef(0)
  const scanStartedAtRef = useRef<number>(0)
  const activeEngineRef = useRef<QrActiveEngineKind>('qr-scanner')
  const isDecodingRef = useRef(false)
  const nativeSupportedRef = useRef<boolean | null>(null)
  const enginePreferenceRef = useRef<QrEnginePreference>('auto')
  const pausedRef = useRef(paused)
  const onDetectRef = useRef(onDetect)
  const onErrorRef = useRef(onError)

  const [nativeSupported, setNativeSupported] = useState<boolean | null>(null)
  const [enginePreference, setEnginePreferenceState] = useState<QrEnginePreference>('auto')
  const [activeEngine, setActiveEngine] = useState<QrActiveEngineKind>('qr-scanner')
  const [cameraStatus, setCameraStatus] = useState<QrCameraStatus>('idle')
  const [cameraError, setCameraError] = useState<QrCameraErrorInfo | null>(null)
  const [cameraMeta, setCameraMeta] = useState<QrCameraMetadata | null>(null)
  const [framesScanned, setFramesScanned] = useState(0)

  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true
  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function')

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    onDetectRef.current = onDetect
  }, [onDetect])

  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])

  const resolveEngineKind = useCallback(
    (preference: QrEnginePreference, supportsNative: boolean): QrActiveEngineKind => {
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

  const releaseHardwareResources = useCallback(() => {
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
  }, [clearScanTimer, disposeWorker])

  const stopCamera = useCallback(
    (nextStatus: QrCameraStatus = 'stopped') => {
      releaseHardwareResources()
      setCameraStatus(nextStatus)
      setCameraMeta(null)
    },
    [releaseHardwareResources],
  )

  const ensureEngineReady = useCallback(
    async (kind: QrActiveEngineKind): Promise<QrActiveEngineKind> => {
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
        nativeSupportedRef.current = supported
        setNativeSupported(supported)
        setActiveEngine(supported ? 'native' : 'qr-scanner')
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Detiene la cámara automáticamente si la pestaña pasa a segundo plano (LOPDP / ahorro de batería).
  useEffect(() => {
    if (!stopOnVisibilityHidden || typeof document === 'undefined') {
      return
    }

    function handleVisibilityChange() {
      if (document.hidden && streamRef.current) {
        stopCamera('stopped')
      }
    }

    function handlePageHide() {
      if (streamRef.current) {
        releaseHardwareResources()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [releaseHardwareResources, stopCamera, stopOnVisibilityHidden])

  // Garantiza liberación total de MediaStream y Web Worker al desmontar.
  useEffect(() => {
    return () => {
      releaseHardwareResources()
    }
  }, [releaseHardwareResources])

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

          if (pausedRef.current) {
            enqueueNextTick()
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
            if (error !== QrScanner.NO_QR_CODE_FOUND && engineUsed === 'native') {
              // Si BarcodeDetector falla en tiempo de ejecución (ej. macOS/WebKit), caer al worker sin reabrir cámara.
              await ensureEngineReady('qr-scanner')
            }
          } finally {
            isDecodingRef.current = false
          }

          if (sessionIdRef.current !== sessionId) {
            return
          }

          setFramesScanned((count) => count + 1)

          if (decodedText && !pausedRef.current) {
            const nowPerf = performance.now()
            const detection: QrCameraDetection = {
              rawText: decodedText,
              engineKind: engineUsed,
              engineLabel: formatQrEngineLabel(engineUsed),
              timeToDetectMs: Math.max(1, Math.round(nowPerf - scanStartedAtRef.current)),
              frameDecodeMs: Math.max(1, Math.round(nowPerf - frameStart)),
              detectedAtIso: new Date().toISOString(),
            }
            scanStartedAtRef.current = nowPerf
            onDetectRef.current?.(detection)
          }

          enqueueNextTick()
        }, SCAN_INTERVAL_MS)
      }

      enqueueNextTick()
    },
    [clearScanTimer, ensureEngineReady],
  )

  const reportError = useCallback((info: QrCameraErrorInfo) => {
    setCameraStatus('error')
    setCameraError(info)
    onErrorRef.current?.(info)
  }, [])

  const startCamera = useCallback(async () => {
    setCameraError(null)

    if (!isSecureContext) {
      reportError({
        kind: 'insecure_context',
        message:
          'La cámara requiere HTTPS (o localhost). Abre U-Trade desde una conexión segura o usa el código manual.',
      })
      return
    }

    if (!hasMediaDevices) {
      reportError({
        kind: 'unsupported',
        message:
          'Este navegador no soporta acceso a la cámara. Usa la pestaña de código manual.',
      })
      return
    }

    // Garantizar que jamás exista un MediaStream previo activo antes de solicitar uno nuevo.
    stopCamera('starting')
    const currentSessionId = sessionIdRef.current + 1
    sessionIdRef.current = currentSessionId
    setFramesScanned(0)

    const supportsNative = nativeSupportedRef.current ?? (await detectNativeQrSupport())
    if (sessionIdRef.current !== currentSessionId) {
      return
    }
    nativeSupportedRef.current = supportsNative
    setNativeSupported(supportsNative)

    const targetEngine = resolveEngineKind(enginePreferenceRef.current, supportsNative)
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
      } catch (initialError) {
        if (
          initialError instanceof DOMException &&
          (initialError.name === 'NotAllowedError' ||
            initialError.name === 'PermissionDeniedError' ||
            initialError.name === 'NotFoundError' ||
            initialError.name === 'DevicesNotFoundError' ||
            initialError.name === 'SecurityError')
        ) {
          throw initialError
        }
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
        reportError({
          kind: 'other',
          message: 'No se pudo vincular el elemento de video de la cámara.',
        })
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
        reportError(classifyCameraError(error))
      }
    }
  }, [
    ensureEngineReady,
    hasMediaDevices,
    isSecureContext,
    reportError,
    resolveEngineKind,
    scheduleNextScan,
    stopCamera,
  ])

  const setEnginePreference = useCallback(
    async (nextPreference: QrEnginePreference) => {
      enginePreferenceRef.current = nextPreference
      setEnginePreferenceState(nextPreference)
      const supportsNative = nativeSupportedRef.current ?? false
      const nextEngine = resolveEngineKind(nextPreference, supportsNative)

      // Si la cámara ya está corriendo, reutilizamos el mismo MediaStream y solo cambiamos el motor.
      if (streamRef.current) {
        await ensureEngineReady(nextEngine)
        scanStartedAtRef.current = performance.now()
      } else {
        setActiveEngine(nextEngine)
      }
    },
    [ensureEngineReady, resolveEngineKind],
  )

  const resetDetectionTimer = useCallback(() => {
    scanStartedAtRef.current = performance.now()
  }, [])

  const clearCameraError = useCallback(() => {
    setCameraError(null)
  }, [])

  return {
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
    clearCameraError,
  }
}
